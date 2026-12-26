# 003: Keycloak for login

**Problem.** Safe login is hard to build: storing passwords, stopping guessing, resetting passwords, ending sessions.

**Choice.** Keycloak, a widely used open-source login server. The user types the password on Keycloak's page. Keycloak then gives the browser a signed token that is valid for 5 minutes, and `app/auth.py` checks its signature, sender, audience and expiry on every request.

Each company is an *organization* in Keycloak, and its ID is also our `tenants.id`. The token carries the company and the role, so the API never has to trust anything the caller types.

**Alternative.** Auth0 or AWS Cognito need no server of our own, but can cost money and are harder to run offline. Writing our own login is a security risk.

**Cost.** About 600 MB of memory, the largest part of our setup. A role change takes up to 5 minutes to arrive, because the old token stays valid until then.

**Details worth knowing.** `infra/keycloak/realm-fleet.json` sets everything up. Keycloak runs in development mode without storage here, so changes made in its admin page are lost when the container is recreated. Production needs `start` mode, HTTPS and its own database.
