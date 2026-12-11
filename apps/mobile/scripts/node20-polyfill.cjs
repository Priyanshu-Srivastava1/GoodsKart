// Stopgap so Expo's Metro runs on Node 20 (Promise.withResolvers arrived in Node 22).
// Loaded via NODE_OPTIONS=--require only; remove once the laptop is on Node 22.
if (typeof Promise.withResolvers !== 'function') {
  Promise.withResolvers = function withResolvers() {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };
}
