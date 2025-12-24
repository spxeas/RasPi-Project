const { Gpio } = require('onoff');
const pin = new Gpio(18, 'out');

console.log('exported');

pin.write(1, (err) => {
  if (err) {
    console.error('write1 error', err.message);
    return cleanup();
  }
  console.log('write1 ok');
  setTimeout(() => {
    pin.write(0, (err2) => {
      if (err2) {
        console.error('write0 error', err2.message);
      } else {
        console.log('write0 ok');
      }
      cleanup();
    });
  }, 1000);
});

function cleanup() {
  try {
    pin.unexport();
    console.log('cleanup done');
  } catch (error) {
    console.error('cleanup error', error.message);
  }
}
