use super::*;
use soroban_sdk::{
    testutils::{Address as _, IssuerFlags, Ledger, MockAuth, MockAuthInvoke},
    token::{StellarAssetClient, TokenClient},
    IntoVal,
};

const START: u64 = 1_800_000_000;
const MONTH: u64 = 30 * 86_400;
const DOLLAR: i128 = 10_000_000;

struct World {
    env: Env,
    vault: PayrollClient<'static>,
    token: TokenClient<'static>,
    admin: StellarAssetClient<'static>,
    owner: Address,
    agent: Address,
}

/// A vault holding $1,000 whose first payday is one month away. The currency needs approval per
/// wallet, so `set_ready` can stand in for a worker approving it (or not) in their wallet.
fn world() -> World {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(START);
    let (owner, agent, issuer) = (Address::generate(&env), Address::generate(&env), Address::generate(&env));
    let asset = env.register_stellar_asset_contract_v2(issuer);
    asset.issuer().set_flag(IssuerFlags::RevocableFlag);
    let token = TokenClient::new(&env, &asset.address());
    let admin = StellarAssetClient::new(&env, &asset.address());
    let id = env.register(Payroll, (&owner, &agent, &asset.address(), START + MONTH, MONTH, none(&env)));
    let vault = PayrollClient::new(&env, &id);
    admin.mint(&id, &(1_000 * DOLLAR));
    World { env, vault, token, admin, owner, agent }
}

fn none(env: &Env) -> Vec<(Address, i128)> {
    Vec::new(env)
}

impl World {
    fn hire(&self, pay: i128, ready: bool) -> Address {
        let worker = Address::generate(&self.env);
        self.vault.set_worker(&worker, &pay);
        self.set_ready(&worker, ready);
        worker
    }
    fn set_ready(&self, worker: &Address, ready: bool) {
        self.admin.set_authorized(worker, &ready);
    }
    fn go_to_payday(&self, n: u64) {
        self.env.ledger().set_timestamp(START + MONTH * n);
    }
    /// From here on, only `who` signs, and only for the one named call.
    fn only(&self, who: &Address, call: &'static str, args: Vec<soroban_sdk::Val>) {
        self.env.mock_auths(&[MockAuth {
            address: who,
            invoke: &MockAuthInvoke { contract: &self.vault.address, fn_name: call, args, sub_invokes: &[] },
        }]);
    }
}

#[test]
fn pays_the_exact_amount_once_per_payday() {
    let w = world();
    let ada = w.hire(100 * DOLLAR, true);
    assert_eq!(w.vault.try_pay(&ada), Err(Ok(Error::NotPayday)));
    w.go_to_payday(1);
    assert!(w.vault.pay(&ada));
    assert_eq!(w.token.balance(&ada), 100 * DOLLAR);
    assert_eq!(w.vault.try_pay(&ada), Err(Ok(Error::NotPayday)));
    w.go_to_payday(2);
    assert!(w.vault.pay(&ada));
    assert_eq!(w.token.balance(&ada), 200 * DOLLAR);
}

#[test]
fn payday_starts_at_the_exact_second() {
    let w = world();
    let ada = w.hire(DOLLAR, true);
    w.env.ledger().set_timestamp(START + MONTH - 1);
    assert_eq!(w.vault.try_pay(&ada), Err(Ok(Error::NotPayday)));
    assert_eq!(w.vault.next_payday(), START + MONTH);
    w.env.ledger().set_timestamp(START + MONTH);
    assert_eq!(w.vault.next_payday(), START + 2 * MONTH);
    assert!(w.vault.pay(&ada));
}

#[test]
fn a_missed_payday_is_still_owed() {
    let w = world();
    let ada = w.hire(100 * DOLLAR, true);
    w.go_to_payday(3);
    for _ in 0..3 {
        assert!(w.vault.pay(&ada));
    }
    assert_eq!(w.vault.try_pay(&ada), Err(Ok(Error::NotPayday)));
    assert_eq!(w.token.balance(&ada), 300 * DOLLAR);
}

#[test]
fn someone_hired_later_is_not_owed_past_paydays() {
    let w = world();
    w.go_to_payday(5);
    let ben = w.hire(100 * DOLLAR, true);
    assert_eq!(w.vault.try_pay(&ben), Err(Ok(Error::NotPayday)));
    w.go_to_payday(6);
    assert!(w.vault.pay(&ben));
}

#[test]
fn rehearsal_finds_a_wallet_that_cannot_receive_and_can_be_retried() {
    let w = world();
    let (ada, ben) = (w.hire(DOLLAR, true), w.hire(DOLLAR, false));
    assert!(w.vault.rehearse(&ada));
    assert_eq!(w.token.balance(&ada), TEST_AMOUNT);
    assert!(!w.vault.rehearse(&ben));
    assert!(!w.vault.rehearse(&ben));
    assert_eq!(w.token.balance(&ben), 0);
    w.set_ready(&ben, true);
    assert!(w.vault.rehearse(&ben));
    // One success per payday: the agent cannot drip money out in test payments.
    assert_eq!(w.vault.try_rehearse(&ada), Err(Ok(Error::AlreadyRehearsed)));
    w.go_to_payday(1);
    assert!(w.vault.rehearse(&ada));
}

#[test]
fn pay_that_cannot_be_delivered_is_set_aside_and_released_later() {
    let w = world();
    let (ada, ben) = (w.hire(100 * DOLLAR, true), w.hire(200 * DOLLAR, false));
    w.go_to_payday(1);
    assert!(!w.vault.pay(&ben));
    assert!(w.vault.pay(&ada), "one bad wallet must not block the others");
    assert_eq!(w.vault.available(), 700 * DOLLAR);
    assert_eq!(w.vault.worker(&ben).waiting, 200 * DOLLAR);
    assert!(w.vault.try_release(&ben).is_err(), "still not ready");
    assert_eq!(w.vault.worker(&ben).waiting, 200 * DOLLAR, "a failed release changes nothing");
    w.set_ready(&ben, true);
    w.env.set_auths(&[]); // nobody signs: anyone may release
    assert_eq!(w.vault.release(&ben), 200 * DOLLAR);
    assert_eq!(w.token.balance(&ben), 200 * DOLLAR);
    assert_eq!(w.vault.available(), 700 * DOLLAR);
    assert_eq!(w.vault.try_release(&ben), Err(Ok(Error::NothingWaiting)));
}

#[test]
fn the_owner_cannot_take_or_cancel_pay_that_is_owed() {
    let w = world();
    let ben = w.hire(200 * DOLLAR, false);
    w.go_to_payday(1);
    assert_eq!(w.vault.try_remove_worker(&ben), Err(Ok(Error::PayIsWaiting)), "payday has passed unpaid");
    assert_eq!(w.vault.try_set_worker(&ben, &1), Err(Ok(Error::PayIsWaiting)), "nor can the pay be cut");
    w.vault.pay(&ben);
    assert_eq!(w.vault.try_remove_worker(&ben), Err(Ok(Error::PayIsWaiting)), "pay is set aside");
    assert_eq!(w.vault.try_withdraw(&(800 * DOLLAR + 1)), Err(Ok(Error::NotEnoughMoney)));
    w.vault.withdraw(&(800 * DOLLAR));
    assert_eq!(w.token.balance(&w.owner), 800 * DOLLAR);
    w.set_ready(&ben, true);
    w.vault.release(&ben);
    w.vault.remove_worker(&ben);
    assert_eq!(w.vault.workers().len(), 0);
}

#[test]
fn the_owner_cannot_withdraw_pay_once_payday_has_come() {
    let w = world();
    let ada = w.hire(100 * DOLLAR, true);
    w.hire(200 * DOLLAR, false);
    assert_eq!(w.vault.owed(), 0);
    w.go_to_payday(2); // two paydays passed, nobody paid yet
    assert_eq!(w.vault.owed(), 600 * DOLLAR);
    assert_eq!(w.vault.available(), 400 * DOLLAR);
    assert_eq!(w.vault.try_withdraw(&(400 * DOLLAR + 1)), Err(Ok(Error::NotEnoughMoney)));
    w.vault.withdraw(&(400 * DOLLAR));
    assert!(w.vault.pay(&ada));
    assert_eq!(w.vault.owed(), 500 * DOLLAR);
    assert_eq!(w.vault.available(), 0);
}

#[test]
fn a_short_vault_still_pays_the_workers_it_can() {
    let w = world();
    let (ada, ben) = (w.hire(600 * DOLLAR, true), w.hire(600 * DOLLAR, true));
    w.go_to_payday(1);
    assert_eq!(w.vault.available(), -200 * DOLLAR);
    assert_eq!(w.vault.try_withdraw(&1), Err(Ok(Error::NotEnoughMoney)));
    assert!(w.vault.pay(&ada));
    assert_eq!(w.vault.try_pay(&ben), Err(Ok(Error::NotEnoughMoney)));
}

#[test]
fn a_stranger_is_never_paid() {
    let w = world();
    let thief = Address::generate(&w.env);
    w.go_to_payday(1);
    assert_eq!(w.vault.try_pay(&thief), Err(Ok(Error::NotAWorker)));
    assert_eq!(w.vault.try_rehearse(&thief), Err(Ok(Error::NotAWorker)));
    assert_eq!(w.vault.try_release(&thief), Err(Ok(Error::NotAWorker)));
    assert_eq!(w.token.balance(&thief), 0);
}

#[test]
fn the_agent_cannot_do_anything_the_owner_does() {
    let w = world();
    let ada = w.hire(DOLLAR, true);
    let thief = Address::generate(&w.env);
    w.only(&w.agent, "set_worker", (&thief, DOLLAR).into_val(&w.env));
    assert!(w.vault.try_set_worker(&thief, &DOLLAR).is_err());
    w.only(&w.agent, "withdraw", (DOLLAR,).into_val(&w.env));
    assert!(w.vault.try_withdraw(&DOLLAR).is_err());
    w.only(&w.agent, "set_agent", (&thief,).into_val(&w.env));
    assert!(w.vault.try_set_agent(&thief).is_err());
    w.only(&w.agent, "remove_worker", (&ada,).into_val(&w.env));
    assert!(w.vault.try_remove_worker(&ada).is_err());
    w.only(&w.agent, "set_paused", (true,).into_val(&w.env));
    assert!(w.vault.try_set_paused(&true).is_err());
}

#[test]
fn only_the_agent_can_run_payday() {
    let w = world();
    let ada = w.hire(DOLLAR, true);
    let thief = Address::generate(&w.env);
    w.go_to_payday(1);
    w.only(&thief, "pay", (&ada,).into_val(&w.env));
    assert!(w.vault.try_pay(&ada).is_err());
    w.only(&w.agent, "pay", (&ada,).into_val(&w.env));
    assert!(w.vault.pay(&ada));
}

#[test]
fn pausing_stops_the_agent_but_not_money_already_owed() {
    let w = world();
    let ben = w.hire(DOLLAR, false);
    w.go_to_payday(1);
    w.vault.pay(&ben);
    w.vault.set_paused(&true);
    w.go_to_payday(2);
    assert_eq!(w.vault.try_pay(&ben), Err(Ok(Error::Paused)));
    assert_eq!(w.vault.try_rehearse(&ben), Err(Ok(Error::Paused)));
    w.set_ready(&ben, true);
    assert_eq!(w.vault.release(&ben), DOLLAR);
}

#[test]
fn an_underfunded_vault_refuses_and_still_owes() {
    let w = world();
    let ada = w.hire(1_001 * DOLLAR, true);
    w.go_to_payday(1);
    assert_eq!(w.vault.try_pay(&ada), Err(Ok(Error::NotEnoughMoney)));
    w.admin.mint(&w.vault.address, &DOLLAR);
    assert!(w.vault.pay(&ada), "paid once the money arrives");
}

#[test]
fn a_vault_can_start_with_its_workers() {
    let w = world();
    let (ada, ben) = (Address::generate(&w.env), Address::generate(&w.env));
    let list = Vec::from_array(&w.env, [(ada.clone(), DOLLAR), (ben.clone(), 2 * DOLLAR), (ada.clone(), 3 * DOLLAR)]);
    let id = w.env.register(Payroll, (&w.owner, &w.agent, &w.token.address, START + MONTH, MONTH, list));
    let vault = PayrollClient::new(&w.env, &id);
    assert_eq!(vault.workers().len(), 2, "listing someone twice updates them");
    assert_eq!(vault.worker(&ada).pay, 3 * DOLLAR);
    assert_eq!(vault.worker(&ben).pay, 2 * DOLLAR);
}

#[test]
#[should_panic(expected = "Error(Contract, #4)")]
fn a_vault_cannot_start_with_unpaid_work() {
    let w = world();
    let list = Vec::from_array(&w.env, [(Address::generate(&w.env), 0i128)]);
    w.env.register(Payroll, (&w.owner, &w.agent, &w.token.address, START + MONTH, MONTH, list));
}

#[test]
#[should_panic(expected = "Error(Contract, #5)")]
fn paydays_must_be_some_time_apart() {
    let w = world();
    w.env.register(Payroll, (&w.owner, &w.agent, &w.token.address, START, 0u64, none(&w.env)));
}

#[test]
fn bad_input_is_refused() {
    let w = world();
    let ada = Address::generate(&w.env);
    for pay in [0, -1] {
        assert_eq!(w.vault.try_set_worker(&ada, &pay), Err(Ok(Error::BadAmount)));
        assert_eq!(w.vault.try_withdraw(&pay), Err(Ok(Error::BadAmount)));
    }
    assert_eq!(w.vault.try_set_worker(&w.vault.address, &1), Err(Ok(Error::NotAWorker)));
    for _ in 0..MAX_WORKERS {
        w.vault.set_worker(&Address::generate(&w.env), &1);
    }
    assert_eq!(w.vault.try_set_worker(&ada, &1), Err(Ok(Error::TooManyWorkers)));
}
