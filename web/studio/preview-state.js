export const PREVIEW_UNAVAILABLE = 'Prévia 3D indisponível. O roteiro foi mantido e pode ser editado. Para exportar o MP4, use um navegador ou aparelho compatível com WebGL.';

export function tryPreview(factory) {
  try { return factory(); }
  catch (error) {
    console.warn('Prévia 3D indisponível:', error?.name || 'Error');
    return null;
  }
}
export function previewStatus(sceneCount, available) {
  return available ? `Prévia pronta · ${sceneCount} cenas` : `Roteiro pronto · ${sceneCount} cenas. ${PREVIEW_UNAVAILABLE}`;
}

export function tryPreviewDraw(draw) {
  try { draw(); return true; }
  catch (error) { console.warn('Falha de quadro na prévia:', error?.name || 'Error'); return false; }
}
