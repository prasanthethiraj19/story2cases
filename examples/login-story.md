# INS-42 — User Login

Priority: High

As a registered customer
I want to sign in with my email and password
So that I can access my account dashboard

## Acceptance Criteria

- Given a registered user When they submit valid credentials Then they are taken to the dashboard
- Given a registered user When they submit three failed attempts Then the account is locked for 15 minutes
- The password must be 8-64 characters
- Given a signed-in user When they click Logout Then the session is cleared and they return to the login page
- Given a user who ticks "Remember me" When they close and reopen the browser Then they remain signed in
- Given a user When they click "Forgot password" Then a reset email is sent to their registered address

Tags: auth, ui, security
