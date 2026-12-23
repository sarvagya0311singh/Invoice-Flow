#!/bin/sh
set -e
psql -v ON_ERROR_STOP=1 --username postgres --dbname postgres -v auth_pw="$DB_AUTH_PASSWORD" <<'SQL'
SELECT 'CREATE ROLE invoiceflow_auth LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'invoiceflow_auth') \gexec
ALTER ROLE invoiceflow_auth PASSWORD :'auth_pw';
SQL
