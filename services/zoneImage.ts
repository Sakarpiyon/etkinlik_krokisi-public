import { Zone } from '../types';

export const getZoneImage = (mapImage: string, zone: Zone, scale = 4.0): Promise<string> => {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) return resolve('');
      const cX = (zone.x / 100) * img.width;
      const cY = (zone.y / 100) * img.height;
      const cW = (zone.width / 100) * img.width;
      const cH = (zone.height / 100) * img.height;
      canvas.width = cW * scale;
      canvas.height = cH * scale;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(img, cX, cY, cW, cH, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/png', 0.95));
    };
    img.src = mapImage;
  });
};
