// Cloudflare build only (aliased in wrangler.jsonc). depd builds its wrappers
// with `new Function`, which Workers forbid; Express calls it at load time.
// Same API, minus the deprecation warnings.
module.exports = function depd() {
  function deprecate() {}
  deprecate.function = (fn) => fn;
  deprecate.property = () => {};
  return deprecate;
};
