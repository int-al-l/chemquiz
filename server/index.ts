import {importFirstDay, updateFirstDay} from './firstDay.ts';
import {openDb} from './db.ts';
import {seed} from './seed.ts';
import {buildApp} from './app.ts';

const db = openDb(process.env.DB_FILE ?? 'data/chemquiz.db');
seed(db);
if (process.env.ODAN_ISSUER && process.env.PUBLIC_URL?.replace(/\/$/, '') === 'https://quiz.odanchem.org') {
  importFirstDay(db);
  updateFirstDay(db);
}
const app = await buildApp(db);
const port = Number(process.env.PORT ?? 3000);
await app.listen({port, host: process.env.HOST ?? '0.0.0.0'});
console.log(`OdanQuiz: http://localhost:${port}`);
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { void app.close().then(() => { db.close(); process.exit(0); }); });
