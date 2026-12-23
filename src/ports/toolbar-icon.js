// Lights the toolbar icon on job pages. The rules are handed to Chrome once, on
// install or update, and Chrome applies them without telling the extension.

const SIZES = [16, 32];

// The icon files are part of the extension, so nothing leaves the computer.
async function litIcon(chromeApi) {
  const images = {};
  for (const size of SIZES) {
    const file = await fetch(chromeApi.runtime.getURL(`icons/icon${size}.png`));
    const canvas = new OffscreenCanvas(size, size);
    const context = canvas.getContext("2d");
    context.drawImage(await createImageBitmap(await file.blob()), 0, 0, size, size);
    images[size] = context.getImageData(0, 0, size, size);
  }
  return images;
}

export async function lightUpOn(chromeApi, pages) {
  const { onPageChanged, PageStateMatcher, SetIcon } = chromeApi.declarativeContent;
  const rule = {
    conditions: pages.map((pageUrl) => new PageStateMatcher({ pageUrl })),
    actions: [new SetIcon({ imageData: await litIcon(chromeApi) })],
  };
  await new Promise((done) => onPageChanged.removeRules(undefined, () => onPageChanged.addRules([rule], done)));
}
