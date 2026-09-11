import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1770000000000 implements MigrationInterface {
  name = 'InitialSchema1770000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS users (
        id uuid NOT NULL,
        name varchar(255) NOT NULL,
        email varchar(255) NOT NULL UNIQUE,
        password_hash varchar(255) NOT NULL,
        created_at timestamp NOT NULL DEFAULT now(),
        CONSTRAINT users_pkey PRIMARY KEY (id)
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS inventory (
        product_id uuid NOT NULL,
        available_quantity integer NOT NULL DEFAULT 0,
        reserved_quantity integer NOT NULL DEFAULT 0,
        CONSTRAINT inventory_pkey PRIMARY KEY (product_id)
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS cart_items (
        id uuid NOT NULL,
        user_id uuid NOT NULL,
        product_id uuid NOT NULL,
        quantity integer NOT NULL,
        created_at timestamp NOT NULL DEFAULT now(),
        updated_at timestamp NOT NULL DEFAULT now(),
        CONSTRAINT cart_items_pkey PRIMARY KEY (id)
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS orders (
        id uuid NOT NULL,
        user_id uuid NOT NULL,
        status varchar(32) NOT NULL DEFAULT 'PENDING',
        total_amount numeric(12, 2) NOT NULL,
        created_at timestamp NOT NULL DEFAULT now(),
        CONSTRAINT orders_pkey PRIMARY KEY (id)
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS order_items (
        id uuid NOT NULL,
        order_id uuid NOT NULL,
        product_id uuid NOT NULL,
        product_name varchar(255) NOT NULL,
        unit_price numeric(12, 2) NOT NULL,
        quantity integer NOT NULL,
        CONSTRAINT order_items_pkey PRIMARY KEY (id)
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS payments (
        id uuid NOT NULL,
        order_id uuid NOT NULL,
        amount numeric(12, 2) NOT NULL,
        status varchar(32) NOT NULL DEFAULT 'PENDING',
        provider varchar(100) NOT NULL DEFAULT 'INTERNAL',
        provider_transaction_id varchar(255),
        created_at timestamp NOT NULL DEFAULT now(),
        CONSTRAINT payments_pkey PRIMARY KEY (id)
      )
    `);

    await queryRunner.query(
      `ALTER TABLE cart_items ADD COLUMN IF NOT EXISTS updated_at timestamp NOT NULL DEFAULT now()`,
    );
    await queryRunner.query(
      `ALTER TABLE cart_items ADD COLUMN IF NOT EXISTS user_id uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE cart_items ADD COLUMN IF NOT EXISTS product_id uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE orders ADD COLUMN IF NOT EXISTS user_id uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE payments ADD COLUMN IF NOT EXISTS order_id uuid`,
    );

    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'users' AND column_name = 'id' AND udt_name = 'uuid'
        ) AND EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'cart_items' AND column_name = 'user_id' AND udt_name = 'uuid'
        ) AND NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conrelid = 'cart_items'::regclass AND confrelid = 'users'::regclass AND contype = 'f'
        ) THEN
          ALTER TABLE cart_items ADD CONSTRAINT cart_items_user_fk
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
        END IF;
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'users' AND column_name = 'id' AND udt_name = 'uuid'
        ) AND EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'orders' AND column_name = 'user_id' AND udt_name = 'uuid'
        ) AND NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conrelid = 'orders'::regclass AND confrelid = 'users'::regclass AND contype = 'f'
        ) THEN
          ALTER TABLE orders ADD CONSTRAINT orders_user_fk
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
        END IF;
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'orders' AND column_name = 'id' AND udt_name = 'uuid'
        ) AND EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'order_items' AND column_name = 'order_id' AND udt_name = 'uuid'
        ) AND NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conrelid = 'order_items'::regclass AND confrelid = 'orders'::regclass AND contype = 'f'
        ) THEN
          ALTER TABLE order_items ADD CONSTRAINT order_items_order_fk
            FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE;
        END IF;
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'orders' AND column_name = 'id' AND udt_name = 'uuid'
        ) AND EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'payments' AND column_name = 'order_id' AND udt_name = 'uuid'
        ) AND NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conrelid = 'payments'::regclass AND confrelid = 'orders'::regclass AND contype = 'f'
        ) THEN
          ALTER TABLE payments ADD CONSTRAINT payments_order_fk
            FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE;
        END IF;
      END $$;
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS payments');
    await queryRunner.query('DROP TABLE IF EXISTS order_items');
    await queryRunner.query('DROP TABLE IF EXISTS orders');
    await queryRunner.query('DROP TABLE IF EXISTS cart_items');
    await queryRunner.query('DROP TABLE IF EXISTS inventory');
    await queryRunner.query('DROP TABLE IF EXISTS users');
  }
}
