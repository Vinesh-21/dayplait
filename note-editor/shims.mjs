/**
 * Functions the editor's libraries call that macOS versions with Safari older than 15.4 lack.
 * Each one is added only where it is missing. Import this before the libraries.
 */
function add(target, name, value) {
  if (!target[name]) Object.defineProperty(target, name, { value, writable: true, configurable: true, enumerable: false });
}

add(Array.prototype, 'at', function at(index) {
  let i = Math.trunc(index) || 0;
  if (i < 0) i += this.length;
  return i < 0 || i >= this.length ? undefined : this[i];
});

add(Object, 'hasOwn', function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(Object(object), key);
});

add(Array.prototype, 'findLast', function findLast(test, thisArg) {
  for (let i = this.length - 1; i >= 0; i--) if (test.call(thisArg, this[i], i, this)) return this[i];
  return undefined;
});
