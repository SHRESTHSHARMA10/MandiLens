"""Reversible canonical mapping and partial price ranges."""

from alembic import op

revision = "002"
down_revision = "001"


def upgrade():
    op.execute(
        """
    ALTER TABLE price ALTER COLUMN low DROP NOT NULL, ALTER COLUMN high DROP NOT NULL,
      ADD COLUMN quality text GENERATED ALWAYS AS
        (case when low is null or high is null then 'modal_only' else 'reported' end) STORED,
      ADD CONSTRAINT valid_range CHECK(modal>0 AND modal<'Infinity'::numeric AND
      (low IS NULL OR (low>0 AND low<=modal)) AND (high IS NULL OR (high>=modal AND high<'Infinity'::numeric)));
    CREATE TABLE original_name(market_id int references market, label text, primary key(market_id,label));
    CREATE TABLE alias_review(a int references market,b int references market,shared_days int,
      decision text not null,primary key(a,b));
    CREATE TABLE market_alias(alias_id int primary key references market,canonical_id int references market,
      active boolean not null default true, check(alias_id<>canonical_id));
    CREATE MATERIALIZED VIEW canonical_price AS
      SELECT DISTINCT ON (day,coalesce(canonical_id,market_id),product_id,unit)
       day,coalesce(canonical_id,market_id) market_id, product_id,unit,low,modal,high,quality
      FROM price p LEFT JOIN market_alias ON alias_id=p.market_id AND active
      ORDER BY day,coalesce(canonical_id,market_id),product_id,unit,quality DESC,p.market_id;
    CREATE UNIQUE INDEX canonical_daily ON canonical_price(day,market_id,product_id,unit);
    CREATE INDEX canonical_product ON canonical_price(product_id,day);
    """
    )


def downgrade():
    op.execute(
        """
    DROP MATERIALIZED VIEW canonical_price;
    DROP TABLE market_alias,alias_review,original_name;
    ALTER TABLE price DROP CONSTRAINT valid_range, DROP COLUMN quality,
      ALTER COLUMN low SET NOT NULL, ALTER COLUMN high SET NOT NULL;
    """
    )
