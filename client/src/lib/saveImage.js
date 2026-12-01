import { toPng } from 'html-to-image';

/** Save an element as a PNG: share sheet on phones that support it, otherwise a download. */
export async function saveElementAsImage(el, name) {
  const url = await toPng(el, { pixelRatio: 2, backgroundColor: '#ffffff' });
  const blob = await (await fetch(url)).blob();
  const file = new File([blob], name, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title: name });
    return;
  }
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
}
