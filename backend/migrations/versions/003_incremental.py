"""Store rejected payloads once, retaining original run memberships and reasons."""

from alembic import op

revision = "003"
down_revision = "002"


def upgrade():
    op.execute(
        """
    SELECT pg_advisory_xact_lock(87321);
    CREATE TABLE rejected_record(
        id bigint generated always as identity primary key,
        source_id smallint not null references source,
        file_name text not null, record jsonb not null,
        occurrence int not null, unique(source_id,file_name,record,occurrence));
    CREATE TABLE rejection(
        run_id bigint references ingestion_run,
        record_id bigint references rejected_record, reason text not null,
        primary key(run_id,record_id));
    CREATE TEMP TABLE old_rejections ON COMMIT DROP AS
      SELECT *,row_number() over (
        partition by run_id,source_id,file_name,record order by reason
      )::int occurrence FROM quarantine;
    INSERT INTO rejected_record(source_id,file_name,record,occurrence)
      SELECT DISTINCT source_id,file_name,record,occurrence FROM old_rejections;
    INSERT INTO rejection SELECT o.run_id,r.id,o.reason FROM old_rejections o
      JOIN rejected_record r USING(source_id,file_name,record,occurrence);
    DO $$ BEGIN
      IF (SELECT count(*) FROM rejection) <> (SELECT count(*) FROM quarantine)
      THEN RAISE EXCEPTION 'lost quarantine memberships'; END IF;
    END $$;
    DROP TABLE quarantine;
    CREATE VIEW quarantine AS SELECT run_id,source_id,file_name,reason,record
      FROM rejection e JOIN rejected_record r ON r.id=e.record_id;
    CREATE TABLE capture_day(file_name text,day date, primary key(file_name,day));
    CREATE INDEX by_day ON capture_day(day);
    CREATE TABLE retention_archive(
        day date primary key, digest text not null, rows bigint not null,
        verified_at timestamptz default now());
    """
    )


def downgrade():
    op.execute(
        """
    CREATE TABLE old_quarantine AS SELECT * FROM quarantine;
    DROP VIEW quarantine;
    ALTER TABLE old_quarantine RENAME TO quarantine;
    ALTER TABLE quarantine ADD FOREIGN KEY(run_id) REFERENCES ingestion_run,
      ADD FOREIGN KEY(source_id) REFERENCES source;
    DROP TABLE rejection,rejected_record,capture_day,retention_archive;
    """
    )
