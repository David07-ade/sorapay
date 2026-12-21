import { test } from "node:test";
import assert from "node:assert/strict";
import { Keypair } from "@stellar/stellar-sdk";
import { buildBurn, checkBurn, decodeHook, encodeHook, toStellarUnits, STELLAR_DOMAIN } from "../lib/cctp.ts";

const treasury = Keypair.random().publicKey();
const stranger = Keypair.random().publicKey();
const good = () => buildBurn(1_000_000n, treasury);

test("a correct transfer passes every check", () => assert.deepEqual(checkBurn(good(), treasury), []));

test("hook data matches Circle's layout: 32-byte header, length 56, then the address", () => {
  const hook = encodeHook(treasury);
  assert.equal(hook.length, 2 + 88 * 2);
  assert.equal(hook.slice(2, 66), "0".repeat(56) + "00000038");
  assert.equal(decodeHook(hook), treasury);
});

test("every setting that would lose or misdirect money is refused", () => {
  const wrong = ("0x" + "11".repeat(32)) as `0x${string}`;
  const cases: Array<[Partial<ReturnType<typeof good>>, RegExp]> = [
    [{ mintRecipient: wrong }, /stuck for good/],
    [{ destinationCaller: wrong }, /stuck for good/],
    [{ destinationCaller: ("0x" + "00".repeat(32)) as `0x${string}` }, /stuck for good/],
    [{ destinationDomain: STELLAR_DOMAIN + 1 }, /not Stellar/],
    [{ hookData: encodeHook(stranger) }, /own treasury/],
    [{ hookData: encodeHook("hello") }, /not a valid Stellar address/],
    [{ hookData: "0x" }, /not written/],
    [{ hookData: (encodeHook(treasury) + "00") as `0x${string}` }, /not written/],
    [{ burnToken: ("0x" + "22".repeat(20)) as `0x${string}` }, /not USDC/],
    [{ amount: 0n }, /more than zero/],
    [{ maxFee: 1_000_000n }, /fee limit/],
  ];
  for (const [change, expected] of cases) assert.match(checkBurn({ ...good(), ...change }, treasury).join(" "), expected);
});

test("one dollar is 1000000 units on CCTP and 10000000 on Stellar", () => assert.equal(toStellarUnits(1_000_000n), 10_000_000n));
