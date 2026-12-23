const test = require('node:test'), a = require('node:assert/strict');
const { load, response, handler } = require('./n08-fixture.cjs');

test('API, slowdown and auth limiters retain independent settings without path bypasses', () => {
    const env = {
        RATE_LIMIT_WINDOW_MS: 1000, RATE_LIMIT_MAX: 30,
        SLOW_DOWN_WINDOW_MS: 2000, SLOW_DOWN_AFTER: 12, SLOW_DOWN_DELAY_MS: 150,
        AUTH_RATE_LIMIT_WINDOW_MS: 3000, AUTH_RATE_LIMIT_MAX: 5
    };
    const capture = options => options;
    const { apiLimiter, apiSpeedLimiter, authLimiter } = load('middleware/rateLimit', { env }, '', {
        'express-rate-limit': capture, 'express-slow-down': capture
    });
    a.deepEqual([apiLimiter.windowMs, apiLimiter.max], [1000, 30]);
    a.deepEqual([authLimiter.windowMs, authLimiter.max], [3000, 5]);
    a.deepEqual([apiSpeedLimiter.windowMs, apiSpeedLimiter.delayAfter, apiSpeedLimiter.delayMs(13)],
        [2000, 12, 150]);
    for (const options of [apiLimiter, apiSpeedLimiter, authLimiter]) a.equal(options.skip, undefined);
});
const logger = { error() {
    }, warn() {
    }, info() {
    } }, requireUser = () => {
}, secret = 'private-db-marker';
const production = { globals: { process: { env: { NODE_ENV: 'production' } } } };
test('auth reuses only the same request and token, separates rejection from outage', async () => {
    const seen = [];
    const supabaseAdmin = {
        auth: {
            async getUser(token) {
                seen.push(token);
                if (token === 'offline')
                    throw Error(secret);
                if (token === 'bad')
                    return { error: { code: 'bad_jwt', message: secret } };
                return { data: { user: { id: token } } };
            }
        }
    };
    const auth = load('middleware/auth', { supabaseAdmin, logger, env: {} }, '', { '@supabase/supabase-js': {} });
    const req = { headers: { authorization: 'Bearer first' } };
    async function verify(r, expected) {
        const res = response();
        let next = 0;
        await auth.requireUser(r, res, () => next++);
        a.equal(res.code, expected);
        a.equal(next, Number(expected === 200));
        a.ok(!JSON.stringify(res).includes(secret));
    }
    await verify(req, 200);
    req.user.id = 'changed';
    await verify(req, 200);
    a.equal(req.user.id, 'first');
    await verify({ headers: req.headers }, 200);
    req.headers.authorization = 'Bearer second';
    await verify(req, 200);
    a.equal(req.user.id, 'second');
    await verify({ headers: {} }, 401);
    await verify({ headers: { authorization: 'Bearer bad' } }, 401);
    await verify({ headers: { authorization: 'Bearer offline' } }, 503);
    a.deepEqual(seen, ['first', 'first', 'second', 'bad', 'offline']);
});
test('unexpected errors are sanitized, sent headers delegate, safe validation survives', () => {
    const { AppError } = load('lib/AppError');
    const { errorHandler } = load('middleware/errorHandler', { AppError, logger: { error() {
                throw Error(secret);
            } } }, '', production);
    for (const value of [null, secret, Error(secret), { code: '23505', message: secret, details: secret, hint: secret }, { get status() {
                throw Error(secret);
            } }, new AppError(secret, 999)]) {
        const res = response();
        errorHandler(value, {}, res, a.fail);
        a.equal(res.code, 500);
        a.deepEqual(res.body, { error: 'Internal server error', code: null, details: null });
    }
    const res = response();
    errorHandler(new AppError('Invalid choice.', 400), {}, res, a.fail);
    a.equal(res.code, 400);
    a.equal(res.body.error, 'Invalid request');
    errorHandler(new AppError('Invalid request body', 400), {}, res, a.fail);
    a.equal(res.body.error, 'Invalid request body');
    let forwarded;
    errorHandler(secret, {}, { headersSent: true }, e => forwarded = e);
    a.equal(forwarded, secret);
});
test('production logs redact nested secrets and remote URLs but keep local startup address', () => {
    const l = load('lib/logger', {}, '', { globals: { ...production.globals, console: { log() {
                }, error() {
                }, warn() {
                } } } });
    l.logger.debug('hidden');
    l.logger.info('[server] listening', { url: 'http://localhost:4000' });
    for (const url of ['https://example.invalid/' + secret, 'http://localhost:4000/?token=' + secret, 'postgres://user:' + secret + '@localhost/db']) {
        l.logger.info('[server] listening', { url, headers: { authorization: 'Bearer ' + secret }, password: secret });
    }
    const entries = l.getLogBuffer();
    a.equal(entries.length, 4);
    a.equal(entries[0].data.url, 'http://localhost:4000');
    a.ok(!JSON.stringify(entries).includes(secret));
});
test('health and rewards keep public failures generic and debug logs stay restricted', async () => {
    let error = null;
    const supabaseAdmin = {
        from() {
            return {
                select() {
                    return this;
                }, eq(k, v) {
                    a.equal(v, 'u');
                    return this;
                }, limit() {
                    return { error };
                }, maybeSingle() {
                    return { error };
                }
            };
        }, rpc() {
            return { error };
        }
    };
    const mocks = { supabaseAdmin, requireUser, logger, env: { NODE_ENV: 'production' } };
    const health = handler(load('routes/health', mocks).healthRouter, '/health');
    const res = response();
    await health({}, res, a.fail);
    a.equal(res.body.database, 'up');
    a.equal(res.code, 200);
    error = { message: secret, details: secret, code: 'XX000' };
    const rewards = load('routes/rewards/rewards', mocks).rewardsRouter;
    const debug = load('routes/debug/debugRoutes', mocks).debugRouter;
    for (const [fn, status] of [[health, 503], [handler(rewards, '/status'), 500], [handler(rewards, '/claim'), 500], [handler(debug, '/logs'), 403], [handler(debug, '/self-destruct'), 403]]) {
        const out = response();
        await fn({ user: { id: 'u' }, body: {} }, out, a.fail);
        a.equal(out.code, status);
        a.ok(!JSON.stringify(out.body).includes(secret));
        if (fn === health)
            a.equal(out.body.database, 'down');
    }
});
test('numeric settings reject invalid values without reading local environment files', () => {
    function config(values) {
        return load('env.server', {}, '', {
            dotenv: { config() {
                } }, 'node:fs': { existsSync: () => false }, globals: {
                process: {
                    cwd: () => __dirname, env: { SUPABASE_URL: 'https://example.invalid', SUPABASE_SECRET_KEY: 'mock', ...values }
                }
            }
        }).env;
    }
    a.equal(config({}).PORT, 4000);
    a.equal(config({ PORT: '0' }).PORT, 0);
    for (const PORT of ['-1', '65536', 'Infinity', '2.5', '30s', ''])
        a.throws(() => config({ PORT }), /Invalid PORT/);
    a.throws(() => config({ RATE_LIMIT_MAX: '0' }), /Invalid RATE_LIMIT_MAX/);
});
test('app orders health before API limits, protects debug, avoids duplicate world limits and sets cache headers', () => {
    const express = require('express'), statics = [];
    const fake = Object.assign(() => express(), express, { static(dir, opts) {
            statics.push(opts);
            return function serve() {
            };
        } });
    for (const mode of ['development', 'production']) {
        const m = {
            env: { NODE_ENV: mode, SUPABASE_URL: 'https://example.invalid' }, requireUser, errorHandler(e, q, r, n) {
            }
        };
        for (const key of ['healthRouter', 'apiLimiter', 'apiSpeedLimiter', 'authLimiter', 'alphaAccessRouter', 'publicAuthRouter', 'authRouter', 'debugRouter', 'worldRouter', 'apiRouter'])
            m[key] = () => {
            };
        const app = load('app', m, '', { express: fake, 'node:fs': { existsSync: () => true } }).createApp();
        const stack = app._router.stack.map(layer => layer.handle);
        for (const fn of [m.apiLimiter, m.apiSpeedLimiter]) {
            a.equal(stack.filter(x => x === fn).length, 1);
            a.ok(stack.indexOf(m.healthRouter) < stack.indexOf(fn));
            a.ok(stack.indexOf(fn) < stack.indexOf(m.worldRouter));
        }
        if (mode === 'development')
            a.equal(stack[stack.indexOf(m.debugRouter) - 1], requireUser);
        else
            a.ok(!stack.includes(m.debugRouter));
    }
    const cache = [];
    const res = { setHeader(k, v) {
            if (k === 'Cache-Control')
                cache.push(v);
        } };
    statics[0].setHeaders(res);
    statics[1].setHeaders(res, '/index.html');
    a.match(cache[0], /immutable/);
    a.match(cache[1], /no-store/);
});
test('shutdown awaits scheduler and rescue drain, fatal marker precedes exit', async () => {
    const events = {}, log = [];
    let listen, gate, finish;
    const wait = new Promise(r => finish = r);
    const m = {
        logger, env: { PORT: 0 }, setCareDecayLogger() {
        }, createApp() {
            return { listen(p, cb) {
                    listen = cb;
                    return { once() {
                        } };
                } };
        }, startRegistryAdoptionScheduler() {
            return async () => {
                log.push('scheduler');
                await wait;
            };
        }, rescueGate: { async drained() {
                log.push('rescue');
            } }, createRescueShutdown(s, g) {
            gate = g;
            return () => {
            };
        }
    };
    load('index', m, '', {
        'node:fs': { writeSync(fd, msg) {
                a.equal(fd, 2);
                log.push(msg);
            } }, globals: { process: { on(k, v) {
                    events[k] = v;
                }, exit(code) {
                    log.push(code);
                } } }
    });
    listen();
    const draining = gate.drained().then(() => log.push('done'));
    await Promise.resolve();
    a.deepEqual(log, ['rescue', 'scheduler']);
    finish();
    await draining;
    a.equal(log.at(-1), 'done');
    for (const name of ['uncaughtException', 'unhandledRejection']) {
        events[name](Error(secret));
        a.equal(log.at(-1), 1);
        a.ok(log.at(-2).includes(name));
        a.ok(!log.at(-2).includes(secret));
    }
});
