import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';

function resolveSparkRoot(): string {
  const candidates = [
    path.resolve(process.cwd(), 'a-new-spark'),
    path.resolve(import.meta.dirname ?? process.cwd(), 'a-new-spark'),
    path.resolve(import.meta.dirname ?? process.cwd(), '..', 'a-new-spark'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'index.html'))) {
      return dir;
    }
  }
  throw new Error('Could not locate a-new-spark/index.html');
}

const SPARK_ROOT = resolveSparkRoot();
const NOT_FOUND_PAGE = path.join(SPARK_ROOT, '404.html');

const app = express();
app.disable('x-powered-by');

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  next();
});

app.use(
  express.static(SPARK_ROOT, {
    index: ['index.html'],
    redirect: true,
    dotfiles: 'ignore',
  })
);

app.use((req: Request, res: Response) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).send('Method not allowed');
    return;
  }
  if (fs.existsSync(NOT_FOUND_PAGE)) {
    res.status(404).sendFile(NOT_FOUND_PAGE);
    return;
  }
  res.status(404).send('Not found');
});

const port = Number(process.env.PORT) || 3000;
app.listen(port, '0.0.0.0', () => {
  console.log(`A New Spark web app ready on port ${port}`);
});
