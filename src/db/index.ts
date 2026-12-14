import 'dotenv/config';
import dns from 'dns';
import net from 'net';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

const fallbackResolver = new dns.Resolver();
fallbackResolver.setServers(['8.8.8.8', '1.1.1.1']);

const fallbackDnsLookup: net.LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, options, (err, address, family) => {
    if (!err) {
      callback(null, address as never, family as never);
      return;
    }

    fallbackResolver.resolve4(hostname, (resolveErr, addresses) => {
      if (resolveErr || !addresses || addresses.length === 0) {
        callback(err, '' as never, 4 as never);
        return;
      }

      if (typeof options === 'object' && options?.all) {
        callback(
          null,
          addresses.map((ip) => ({ address: ip, family: 4 })) as never,
          undefined as never
        );
        return;
      }

      callback(null, addresses[0] as never, 4 as never);
    });
  });
};

const createFallbackStream = () => {
  const socket = new net.Socket();
  const origConnect = socket.connect.bind(socket);
  socket.connect = ((...args: unknown[]) => {
    if (typeof args[0] === 'number' && typeof args[1] === 'string') {
      return origConnect({
        port: args[0],
        host: args[1],
        lookup: fallbackDnsLookup,
      });
    }
    return (origConnect as (...a: unknown[]) => net.Socket)(...args);
  }) as typeof socket.connect;
  return socket;
};

export const createPool = () => {
  if (!global._postgresPool) {
    const databaseUrl = process.env['DATABASE_URL'];
    const isLocalUrl =
      databaseUrl?.includes('localhost') || databaseUrl?.includes('127.0.0.1');

    global._postgresPool = new Pool(
      databaseUrl
        ? {
            connectionString: databaseUrl,
            ssl:
              isLocalUrl || databaseUrl.includes('sslmode=')
                ? undefined
                : { rejectUnauthorized: false },
            stream: isLocalUrl ? undefined : createFallbackStream,
            max: 10,
            connectionTimeoutMillis: 15000,
          }
        : {
            host: process.env['SQL_HOST'],
            user: process.env['SQL_USER'],
            password: process.env['SQL_PASSWORD'],
            database: process.env['SQL_DB_NAME'],
            max: 10,
            connectionTimeoutMillis: 15000,
          }
    );

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });
