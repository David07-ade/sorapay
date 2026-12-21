//! SoraPay payroll vault.
//!
//! The vault holds a business's payroll money. Two people can act on it:
//!
//! - the **owner** decides who works here and what each person earns, and can take spare money out;
//! - the **agent** (software, possibly an AI) can only trigger things the owner already decided.
//!
//! No function the agent can call takes a destination or an amount. So an agent that is hacked, or
//! talked into something by a clever message, still cannot send money anywhere except to a listed
//! worker, for exactly their pay, once per payday.
#![no_std]
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, token,
    Address, Env, Vec,
};

/// Sent in a rehearsal to prove that a wallet can receive: 0.01 with 7 decimals.
pub const TEST_AMOUNT: i128 = 100_000;
pub const MAX_WORKERS: u32 = 50;

const DAY: u32 = 17_280; // ledgers, at about 5 seconds each
const KEEP: u32 = 45 * DAY; // how long stored data is kept alive after each use: past a monthly payday

#[contracterror]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u32)]
pub enum Error {
    NotAWorker = 1,
    NotPayday = 2,
    NotEnoughMoney = 3,
    BadAmount = 4,
    BadSchedule = 5,
    TooManyWorkers = 6,
    PayIsWaiting = 7,
    AlreadyRehearsed = 8,
    NothingWaiting = 9,
    Paused = 10,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Worker {
    pub pay: i128,
    /// The next payday (0 is the first) this worker has not been paid for.
    pub next_due: u32,
    /// Pay set aside because the wallet could not receive it. Belongs to the worker.
    pub waiting: i128,
    /// 1 + the payday last rehearsed for; 0 means never.
    pub rehearsed: u32,
    /// Whether the last attempt to send to this wallet worked.
    pub ready: bool,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Config {
    pub owner: Address,
    pub agent: Address,
    pub token: Address,
    pub first_payday: u64,
    pub interval: u64,
    pub paused: bool,
}

#[contracttype]
enum Key {
    Config,
    /// Every listed worker's address, for display and for the size limit.
    List,
    /// Total pay set aside for workers. The owner cannot withdraw it.
    Reserved,
    Worker(Address),
}

#[contractevent]
pub struct Rehearsed {
    #[topic]
    pub worker: Address,
    pub ready: bool,
}

#[contractevent]
pub struct Paid {
    #[topic]
    pub worker: Address,
    pub payday: u32,
    pub amount: i128,
    /// False means the wallet could not receive it, and it was set aside instead.
    pub delivered: bool,
}

#[contractevent]
pub struct Released {
    #[topic]
    pub worker: Address,
    pub amount: i128,
}

#[contract]
pub struct Payroll;

#[contractimpl]
impl Payroll {
    /// `workers` is the starting list of who works here and what each earns; it may be empty.
    pub fn __constructor(
        env: Env,
        owner: Address,
        agent: Address,
        token: Address,
        first_payday: u64,
        interval: u64,
        workers: Vec<(Address, i128)>,
    ) {
        if interval == 0 {
            panic_with_error!(&env, Error::BadSchedule);
        }
        let config = Config { owner, agent, token, first_payday, interval, paused: false };
        env.storage().instance().set(&Key::Config, &config);
        env.storage().instance().set(&Key::List, &Vec::<Address>::new(&env));
        env.storage().instance().set(&Key::Reserved, &0i128);
        for (worker, pay) in workers.iter() {
            if let Err(error) = put_worker(&env, &config, &worker, pay) {
                panic_with_error!(&env, error);
            }
        }
    }

    // ---- owner ----

    /// Add a worker, or change what an existing one earns. A new worker is first due on the next
    /// payday that has not happened yet, so adding someone never owes them past pay.
    pub fn set_worker(env: Env, worker: Address, pay: i128) -> Result<(), Error> {
        let config = Self::config(env.clone());
        config.owner.require_auth();
        put_worker(&env, &config, &worker, pay)
    }

    /// Remove a worker. Refused while pay is set aside for them or a past payday is unpaid, so
    /// removing someone can never be a way to keep money they have earned.
    pub fn remove_worker(env: Env, worker: Address) -> Result<(), Error> {
        let config = Self::config(env.clone());
        config.owner.require_auth();
        let record = load(&env, &worker)?;
        if record.waiting > 0 || record.next_due < paydays_passed(&env, &config) {
            return Err(Error::PayIsWaiting);
        }
        let mut list = Self::workers(env.clone());
        if let Some(i) = list.first_index_of(&worker) {
            list.remove(i);
        }
        env.storage().instance().set(&Key::List, &list);
        env.storage().persistent().remove(&Key::Worker(worker));
        Ok(())
    }

    pub fn set_agent(env: Env, agent: Address) {
        let mut config = Self::config(env.clone());
        config.owner.require_auth();
        config.agent = agent;
        env.storage().instance().set(&Key::Config, &config);
    }

    /// Stop the agent from doing anything. Pay already set aside can still be released.
    pub fn set_paused(env: Env, paused: bool) {
        let mut config = Self::config(env.clone());
        config.owner.require_auth();
        config.paused = paused;
        env.storage().instance().set(&Key::Config, &config);
    }

    /// Take out money that no worker is owed. It always goes to the owner.
    pub fn withdraw(env: Env, amount: i128) -> Result<(), Error> {
        let config = Self::config(env.clone());
        config.owner.require_auth();
        if amount <= 0 {
            return Err(Error::BadAmount);
        }
        if amount > Self::available(env.clone()) {
            return Err(Error::NotEnoughMoney);
        }
        let vault = env.current_contract_address();
        token::Client::new(&env, &config.token).transfer(&vault, &config.owner, &amount);
        Ok(())
    }

    // ---- agent ----

    /// Send a tiny test payment to find out, before payday, whether a wallet can receive.
    /// A wallet that worked is not tested again until the next payday; one that failed can be
    /// retried, because a failed test costs nothing. Returns whether the wallet is ready.
    pub fn rehearse(env: Env, worker: Address) -> Result<bool, Error> {
        let config = agent_only(&env)?;
        let mut record = load(&env, &worker)?;
        let round = paydays_passed(&env, &config) + 1;
        if record.ready && record.rehearsed == round {
            return Err(Error::AlreadyRehearsed);
        }
        if Self::available(env.clone()) < TEST_AMOUNT {
            return Err(Error::NotEnoughMoney);
        }
        record.ready = try_send(&env, &config.token, &worker, TEST_AMOUNT);
        record.rehearsed = round;
        save(&env, &worker, &record);
        Rehearsed { worker, ready: record.ready }.publish(&env);
        Ok(record.ready)
    }

    /// Pay a worker for the oldest payday they are still owed. If the wallet cannot receive it, the
    /// pay is set aside for them. Returns whether it was delivered.
    pub fn pay(env: Env, worker: Address) -> Result<bool, Error> {
        let config = agent_only(&env)?;
        let mut record = load(&env, &worker)?;
        if record.next_due >= paydays_passed(&env, &config) {
            return Err(Error::NotPayday);
        }
        // Other workers' overdue pay is not held against this one: whoever is paid first is paid.
        if balance(&env, &config) - reserved(&env) < record.pay {
            return Err(Error::NotEnoughMoney);
        }
        let payday = record.next_due;
        record.next_due += 1;
        record.ready = try_send(&env, &config.token, &worker, record.pay);
        if !record.ready {
            record.waiting += record.pay;
            set_reserved(&env, reserved(&env) + record.pay);
        }
        save(&env, &worker, &record);
        Paid { worker, payday, amount: record.pay, delivered: record.ready }.publish(&env);
        Ok(record.ready)
    }

    // ---- anyone ----

    /// Deliver pay that was set aside. Anyone may call this, because it can only go to the worker.
    pub fn release(env: Env, worker: Address) -> Result<i128, Error> {
        let config = Self::config(env.clone());
        let mut record = load(&env, &worker)?;
        let amount = record.waiting;
        if amount == 0 {
            return Err(Error::NothingWaiting);
        }
        record.waiting = 0;
        record.ready = true;
        save(&env, &worker, &record);
        set_reserved(&env, reserved(&env) - amount);
        // Fails, and undoes the lines above, if the wallet still cannot receive.
        let vault = env.current_contract_address();
        token::Client::new(&env, &config.token).transfer(&vault, &worker, &amount);
        Released { worker, amount }.publish(&env);
        Ok(amount)
    }

    pub fn config(env: Env) -> Config {
        // Only this vault's own data. `instance().extend_ttl` would also renew the program's code, which
        // every vault shares and which costs hundreds of times more: whoever deploys it renews that.
        let vault = env.current_contract_address();
        env.deployer().extend_ttl_for_contract_instance(vault, KEEP / 2, KEEP);
        env.storage().instance().get(&Key::Config).unwrap()
    }

    pub fn workers(env: Env) -> Vec<Address> {
        env.storage().instance().get(&Key::List).unwrap()
    }

    pub fn worker(env: Env, worker: Address) -> Result<Worker, Error> {
        load(&env, &worker)
    }

    /// Everything workers are owed right now: pay set aside, plus every payday that has passed
    /// without being paid.
    pub fn owed(env: Env) -> i128 {
        let passed = paydays_passed(&env, &Self::config(env.clone()));
        Self::workers(env.clone()).iter().fold(reserved(&env), |sum, address| {
            let w = load(&env, &address).unwrap();
            sum + w.pay * i128::from(passed.saturating_sub(w.next_due))
        })
    }

    /// Money in the vault that no worker is owed. Negative if the vault cannot cover what is owed.
    pub fn available(env: Env) -> i128 {
        let config = Self::config(env.clone());
        balance(&env, &config) - Self::owed(env)
    }

    /// When the next payday happens, in seconds since 1970.
    pub fn next_payday(env: Env) -> u64 {
        let config = Self::config(env.clone());
        config.first_payday + u64::from(paydays_passed(&env, &config)) * config.interval
    }
}

fn put_worker(env: &Env, config: &Config, worker: &Address, pay: i128) -> Result<(), Error> {
    if pay <= 0 {
        return Err(Error::BadAmount);
    }
    // The vault paying itself would mark someone as paid without any money leaving.
    if *worker == env.current_contract_address() {
        return Err(Error::NotAWorker);
    }
    let passed = paydays_passed(env, config);
    let record = match load(env, worker) {
        // A change must not touch a payday that has already happened.
        Ok(existing) if existing.next_due < passed => return Err(Error::PayIsWaiting),
        Ok(existing) => Worker { pay, ..existing },
        Err(_) => {
            let mut list = Payroll::workers(env.clone());
            if list.len() >= MAX_WORKERS {
                return Err(Error::TooManyWorkers);
            }
            list.push_back(worker.clone());
            env.storage().instance().set(&Key::List, &list);
            Worker { pay, next_due: passed, waiting: 0, rehearsed: 0, ready: false }
        }
    };
    save(env, worker, &record);
    Ok(())
}

fn agent_only(env: &Env) -> Result<Config, Error> {
    let config = Payroll::config(env.clone());
    config.agent.require_auth();
    if config.paused {
        return Err(Error::Paused);
    }
    Ok(config)
}

/// How many paydays have happened. Zero before the first one.
fn paydays_passed(env: &Env, config: &Config) -> u32 {
    let now = env.ledger().timestamp();
    if now < config.first_payday {
        return 0;
    }
    u32::try_from((now - config.first_payday) / config.interval + 1).unwrap()
}

/// Send, reporting failure instead of stopping, so one bad wallet cannot block everyone's pay.
fn try_send(env: &Env, token: &Address, to: &Address, amount: i128) -> bool {
    let vault = env.current_contract_address();
    matches!(token::Client::new(env, token).try_transfer(&vault, to, &amount), Ok(Ok(())))
}

fn balance(env: &Env, config: &Config) -> i128 {
    token::Client::new(env, &config.token).balance(&env.current_contract_address())
}

fn load(env: &Env, worker: &Address) -> Result<Worker, Error> {
    env.storage().persistent().get(&Key::Worker(worker.clone())).ok_or(Error::NotAWorker)
}

fn save(env: &Env, worker: &Address, record: &Worker) {
    let key = Key::Worker(worker.clone());
    env.storage().persistent().set(&key, record);
    env.storage().persistent().extend_ttl(&key, KEEP / 2, KEEP);
}

fn reserved(env: &Env) -> i128 {
    env.storage().instance().get(&Key::Reserved).unwrap_or(0)
}

fn set_reserved(env: &Env, amount: i128) {
    env.storage().instance().set(&Key::Reserved, &amount);
}

#[cfg(test)]
mod test;
