import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

export const CATALOG_PROTO_PATH = existsSync(resolve(__dirname, './protos/catalog.proto'))
  ? resolve(__dirname, './protos/catalog.proto')
  : resolve(__dirname, '../src/protos/catalog.proto');

export const INVENTORY_PROTO_PATH = existsSync(resolve(__dirname, './protos/inventory.proto'))
  ? resolve(__dirname, './protos/inventory.proto')
  : resolve(__dirname, '../src/protos/inventory.proto');
