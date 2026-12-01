# Taste

## Workflow

- Expects features to be verified end to end against the running app (real UI clicks and real API/export responses) before the assistant reports work as done — typecheck and unit tests alone are not accepted as proof. Confidence: 0.7
- When reporting a bug to fix, wants a narrowly scoped fix ("fix this alone and keep remaining changes as it is") — no opportunistic refactors or edits to unrelated code. Confidence: 0.75

## UI

- Wants user actions to visibly change the UI — every uploaded/attached item should appear immediately with its status (including failures and the reason), never fail silently. Confidence: 0.6
