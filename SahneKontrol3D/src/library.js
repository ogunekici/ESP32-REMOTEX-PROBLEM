// GEÇİCİ İSKELET — library ajanı tarafından değiştirilecek
export const CATEGORIES = [{ kind: 'light', name: 'LED Par' }];
export const BUILTIN_MODELS = [
  { id: 'par-led-rgb', kind: 'light', category: 'LED Par', name: 'LED Par 54x3W RGB', short: 'Par', lightType: 'par', params: ['dim','r','g','b'], beam: 25, lumens: 2500, power: 180, weight: 2.5, body: { shape: 'par', size: [0.25,0.3,0.25] }, defaultHeight: 4 },
];
export const AREA_TEMPLATES = [{ id: 'bos', name: 'Boş salon', area: {}, objects: [] }, { id: 'dugun-salonu', name: 'Düğün salonu', area: {}, objects: [{ model: 'par-led-rgb', pos: [0, 4, 0] }] }];
