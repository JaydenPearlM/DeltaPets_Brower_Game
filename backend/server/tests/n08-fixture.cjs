const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
// Compile in isolation so internal imports only see the supplied doubles.
// Extra exports expose private functions to tests without changing production APIs.
function load(name, doubles = {}, expose = '', overrides = {}) {
    const file = path.join(__dirname, '../src', name + '.ts');
    const source = fs.readFileSync(file, 'utf8') + '\n' + expose;
    const js = ts.transpile(source, { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true });
    const result = {};
    const imports = key => {
        if (Object.hasOwn(overrides, key))
            return overrides[key];
        if (key.startsWith('.'))
            return doubles;
        if (key === '@supabase/supabase-js')
            throw Error('Supply a Supabase mock');
        return require(key);
    };
    const globals = { setInterval: () => ({ unref() {
            } }), ...overrides.globals };
    new Function('require', 'exports', '__dirname', ...Object.keys(globals), js)(imports, result, path.dirname(file), ...Object.values(globals));
    return result;
}
function response() {
    return {
        code: 200, headers: {}, set(k, v) {
            this.headers[k] = v;
            return this;
        },
        status(n) {
            this.code = n;
            return this;
        }, json(value) {
            this.body = value;
            return this;
        }
    };
}
function handler(router, path) {
    return router.stack.find(layer => layer.route?.path === path).route.stack.at(-1).handle;
}
module.exports = { load, response, handler };
