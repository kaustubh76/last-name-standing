# Bloxchain builder feedback (Last Name Standing)

**What we built.** Five governed accounts from the official Sepolia `BasicFactory`, using `@bloxchain/sdk` 2.0.2 and
`@bloxchain/contracts` 2.0.0:
- **A league Treasury.** REFEREE requests; COUNCIL approves after a 24-hour time-lock, or cancels.
- **Four agent vaults.** Each agent's key may only *sign* `commit`/`reveal` on one allowlisted contract, and a broadcaster relays.

Everything is live on Sepolia (addresses and tx links in the [README](README.md)); `npm run vaults` audits the policy on-chain. We
also send the Builder Feedback Form; this file is the long version.

Each item below gives the symptom, what it cost us, our workaround (with the file) and a suggestion.

## What worked well
- **Enforcement holds.** The governance model held up under deliberate abuse. Six attacks, sent as real transactions, each failed
  with exactly the expected error and decoded cleanly with `explainError` + `ALL_ERROR_ABI`:
  - `NoPermission` ×2;
  - `TargetNotWhitelisted`;
  - `ResourceNotFound`;
  - `SignerNotAuthorized` ×2.
- **Official addresses ship in the package** (`official-deployed-addresses.json` + `resolveOfficialNetwork`), so nothing about
  Bloxchain is hard-coded in our code.
- **`enforceHandlerRelations = false` on `requestAndApproveExecution`** lets custom registered functions (our `commit`/`reveal`) run
  through the standard meta-transaction path.
- **The protected `BROADCASTER_ROLE` accepts `ADD_FUNCTION_TO_ROLE`**, so we needed no separate relay role.
- **`resolveHandlerForSelectors`, `flowReadiness` and `waitForTransactionAndAssertInner`** each removed a whole class of guesswork once
  we found them.

## Friction, in the order it cost us time

1. **The docs describe 1.x; SDK 2.0.2 and contracts 2.0.0 shipped on Dec 2.**
   - **Cost:** we built from source (`EngineBlox`, `RuntimeRBAC`, `GuardController`, `BasicAccount`) and the repo's
     `scripts/sanity-sdk` tests, for example `runtime-rbac/base-test.ts` for the signed role-batch pattern.
   - **Suggestion:** a "2.0 changes" page, and a pinned docs version per SDK release.

2. **The `executeWithTimeLock` docstring says to use `0x00000000` as the selector for a native ETH transfer.**
   - **Problem:** that is stale and reverts. The real value is `NATIVE_TRANSFER_SELECTOR` = `0xd8cb519d`, plus
     `keccak256("NATIVE_TRANSFER")` as the operation.
   - **Suggestion:** fix the docstring and export a typed helper, `nativeTransferParams(to, value)`.

3. **Inner failures don't revert the outer transaction.**
   - **Symptom:** `eth_estimateGas` happily picks a limit at which the *inner* batch runs out of gas. The receipt then says success
     while the record is `FAILED` with result `0x`.
   - **Cost:** failed transactions during setup, before we understood it.
   - **Workaround:** every write sends an explicit `BLOX_GAS` (30M; [`runner/src/env.ts`](runner/src/env.ts)) and is followed by
     `waitForTransactionAndAssertInner` ([`runner/src/vault.ts`](runner/src/vault.ts)).
   - **Suggestion:** have the SDK's send helpers default to asserting the inner result, and/or have `estimateGas` helpers add the
     inner call's needs.

4. **A `FAILED` inner call with no revert data has nothing to decode.** An example is ETH attached to a non-payable target.
   - **Problem:** relay code that checks "was there an error?" treats it as a success.
   - **Workaround:** we judge by `statusName !== "COMPLETED"` ([`runner/src/vault.ts`](runner/src/vault.ts)).
   - **Suggestion:** make the outcome type carry an explicit `ok`, and document this case.

5. **Stale reads behind load-balanced RPCs** (we used publicnode). Two symptoms:
   - a function schema read right after the guard batch came back missing (`ResourceNotFound`);
   - `createMetaTxParams` read a stale signer nonce, so the SDK's pre-send simulation said `InvalidNonce` and nothing was sent.

   **Workaround:** retry reads; re-sign on `InvalidNonce` (`signAndSubmit` in [`runner/src/vault.ts`](runner/src/vault.ts)).

   **Suggestion:** let callers pass an explicit nonce, or a `blockTag`/minimum block for those reads.

6. **Gas on Sepolia after the repricing.**
   - **Cost:** a `BasicFactory` mint costs ~77M gas on Sepolia but ~16M on an anvil fork. Public RPCs cap `eth_call` at 50M, so the
     SDK's pre-send simulation fails with `OperationFailed` even though the send would succeed.
   - **Workaround:** `simulationMode: "skip"` ([`runner/scripts/03-mint.ts`](runner/scripts/03-mint.ts)).
   - **Suggestion:** document the real mint cost per network, and the "simulation cap" failure mode.

7. **Role configuration is meta-transaction only.**
   - **Problem:** the owner can't change roles with a plain transaction. It must sign `roleConfigBatchRequestAndApprove`, and the
     broadcaster must submit it. That was surprising, and we only found the pattern in tests.
   - **Suggestion:** a short "configure roles on a fresh BasicAccount" guide with this exact flow.

8. **`getTransaction(txId)` is role-gated even for reads.** A read-only dashboard must call it *as* a role holder: we use the REFEREE
   address as `from`, and it can't go through Multicall3.
   - **Suggestion:** a public view for request status and release time. The data is on-chain anyway.

9. **A security footgun worth a loud warning.**
   - **Risk:** granting `SIGN_META_APPROVE` or `SIGN_META_CANCEL` lets the signed path approve a time-locked request without waiting
     for its release time. That defeats the 24-hour review.
   - **What we did:** we never grant them, and `npm run status` checks that no META action is granted.
   - **Suggestion:** a warning in the docs and in `flowReadiness` whenever a time-locked operation also has a signed-approve grant.

## Smaller notes
- **Treasury payees.** Native-transfer payees need no allowlist, and adding one reverts. Docs could say so.
- **Factory checks.** `BasicFactory.cloneBlox` requires `msg.sender == owner` and a time-lock between 1 and 90 days. The errors are
  clear, but the limits aren't in the docs.
- **Mismatched requests.** A mismatched request can only be cancelled by COUNCIL. That is exactly right; we use it in our demo.
