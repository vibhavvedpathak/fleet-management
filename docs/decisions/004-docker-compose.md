# 004: Docker Compose for the local setup

**Problem.** The platform needs a database, a login server, a message broker and our own programs. Installing them by hand differs on every computer.

**Choice.** `docker-compose.yml` lists them all, and one command starts them in the right order. "Health checks" make each service wait until the ones it needs really answer. A one-time service, `migrate`, updates the tables and adds the demo companies before the API starts.

**Alternative.** Kubernetes does this for many servers. For one computer it only adds work.

**Cost.** Docker Desktop uses memory (about 900 MB for our containers in step 1), and a code change needs a rebuild.
