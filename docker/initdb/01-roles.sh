#!/bin/sh
set -e
psql -v ON_ERROR_STOP=1 --username postgres --dbname postgres \
  -v owner_pw="$DB_OWNER_PASSWORD" -v app_pw="$DB_APP_PASSWORD" <<'SQL'
CREATE ROLE invoiceflow_owner LOGIN PASSWORD :'owner_pw'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE ROLE invoiceflow_app LOGIN PASSWORD :'app_pw'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE DATABASE invoiceflow_dev OWNER invoiceflow_owner;
CREATE DATABASE invoiceflow_test OWNER invoiceflow_owner;
SQL
for db in invoiceflow_dev invoiceflow_test; do
  psql -v ON_ERROR_STOP=1 --username postgres --dbname "$db" <<'SQL'
ALTER SCHEMA public OWNER TO invoiceflow_owner;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO invoiceflow_app;
ALTER DEFAULT PRIVILEGES FOR ROLE invoiceflow_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO invoiceflow_app;
ALTER DEFAULT PRIVILEGES FOR ROLE invoiceflow_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO invoiceflow_app;
SQL
done
