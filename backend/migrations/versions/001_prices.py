"""Daily wholesale facts and import audit."""

from alembic import op

revision = "001"
down_revision = None


def upgrade():
    op.execute(
        """
    CREATE EXTENSION IF NOT EXISTS postgis;
    CREATE TABLE unit(code text primary key, kilograms int not null check(kilograms>0));
    INSERT INTO unit VALUES ('INR/quintal',100);
    CREATE TABLE source(id smallint primary key, name text unique not null, resource uuid unique not null);
    INSERT INTO source VALUES
      (1,'current','9ef84268-d588-465a-a308-a864a43d0070'),
      (2,'variety','35985678-0d79-46b4-9ed6-6f13308a1d24');
    CREATE TABLE ingestion_run(
      id bigint generated always as identity primary key, started timestamptz default now(),
      finished timestamptz, status text not null, details jsonb);
    CREATE TABLE market(
      id int generated always as identity primary key, state_key text not null,
      district_key text not null, name text not null, location geography(Point,4326),
      unique(state_key,district_key,name));
    CREATE TABLE product(
      id int generated always as identity primary key, crop text not null,
      variety text not null, grade text not null, unique(crop,variety,grade));
    CREATE TABLE price(
      day date not null, market_id int references market, product_id int references product,
      unit text not null references unit, low numeric not null, modal numeric not null, high numeric not null,
      source_id smallint not null references source, file_name text not null, run_id bigint not null references ingestion_run,
      primary key(day,market_id,product_id,unit),
      check(low>0 and low<=modal and modal<=high and high<'Infinity'::numeric));
    CREATE INDEX series ON price(market_id,product_id,day);
    CREATE INDEX product_date ON price(product_id,day);
    CREATE TABLE quarantine(run_id bigint references ingestion_run, source_id smallint references source,
      file_name text not null, reason text not null, record jsonb not null);
    CREATE TABLE daily_check(run_id bigint references ingestion_run,crop text,day date,
      expected int not null, received int not null, rejected int not null, duplicates int not null,
      primary key(run_id,crop,day), check(expected=received));
    CREATE TABLE capture(run_id bigint references ingestion_run, file_name text,
      total int not null, scoped int not null, primary key(run_id,file_name));
    """
    )


def downgrade():
    op.execute(
        "DROP TABLE capture,daily_check,quarantine,price,product,market,ingestion_run,source,unit"
    )
