import * as THREE from 'three';

export function createAblaqStoneTexture(
  baseColor: string,
  stripeColor: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 256, 256);

  const rowH = 32;
  for (let row = 0; row < 8; row++) {
    const y = row * rowH;
    const isStripe = row % 2 === 1;
    ctx.fillStyle = isStripe ? stripeColor : baseColor;
    ctx.fillRect(0, y, 256, rowH);

    for (let i = 0; i < 65; i++) {
      const gx = (i * 47 + row * 19) % 256;
      const gy = y + ((i * 23) % rowH);
      ctx.fillStyle = isStripe ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
      ctx.fillRect(gx, gy, 3, 2);
    }

    ctx.fillStyle = 'rgba(20, 18, 15, 0.25)';
    ctx.fillRect(0, y, 256, 2);
    const offset = (row % 2) * 32;
    for (let x = offset; x < 256; x += 64) {
      ctx.fillRect(x, y, 2, rowH);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createRoadTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#2d3138';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 420; i++) {
    const x = (i * 73) % 256;
    const y = (i * 139) % 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.12)';
    ctx.fillRect(x, y, 3, 3);
  }

  ctx.fillStyle = '#d6b46c';
  ctx.fillRect(124, 16, 8, 84);
  ctx.fillRect(124, 148, 8, 84);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createMarbleTileTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const tile = 64;
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      const dark = (x + y) % 2 === 0;
      ctx.fillStyle = dark ? '#d8cfc0' : '#f1ebe0';
      ctx.fillRect(x * tile, y * tile, tile, tile);
      ctx.strokeStyle = 'rgba(110, 90, 65, 0.25)';
      ctx.strokeRect(x * tile, y * tile, tile, tile);
    }
  }

  ctx.strokeStyle = 'rgba(180, 128, 52, 0.35)';
  ctx.lineWidth = 2;
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      const cx = x * tile + tile / 2;
      const cy = y * tile + tile / 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 14);
      ctx.lineTo(cx + 14, cy);
      ctx.lineTo(cx, cy + 14);
      ctx.lineTo(cx - 14, cy);
      ctx.closePath();
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createPlazaTileTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#ddd0ba';
  ctx.fillRect(0, 0, 256, 256);

  const cell = 64;
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      const alt = (x + y) % 2 === 0;
      ctx.fillStyle = alt ? '#e7dcc8' : '#cfc0a5';
      ctx.fillRect(x * cell + 2, y * cell + 2, cell - 4, cell - 4);
      ctx.strokeStyle = 'rgba(72, 58, 42, 0.28)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x * cell, y * cell, cell, cell);
    }
  }

  // Subtle basalt star inlay in center of each repeat tile
  ctx.fillStyle = '#4a453f';
  ctx.beginPath();
  ctx.moveTo(128, 108);
  ctx.lineTo(148, 128);
  ctx.lineTo(128, 148);
  ctx.lineTo(108, 128);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 9);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createRugTexture(accentColor: string, maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#6c1d1a';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = '#d9b56c';
  ctx.lineWidth = 10;
  ctx.strokeRect(12, 12, 232, 232);

  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 4;
  ctx.strokeRect(26, 26, 204, 204);

  ctx.fillStyle = '#1f2937';
  ctx.beginPath();
  ctx.moveTo(128, 48);
  ctx.lineTo(208, 128);
  ctx.lineTo(128, 208);
  ctx.lineTo(48, 128);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#e7c882';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = accentColor;
  ctx.beginPath();
  ctx.arc(128, 128, 26, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createInteriorPhotoTexture(
  title: string,
  subtitle: string,
  theme: 'damascus' | 'coast' | 'noria' | 'food' | 'cafe' | 'shop' | 'hotel',
  accentColor: string,
  maxAnisotropy: number,
  customImageUrl?: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const drawFallback = (img?: HTMLImageElement) => {
    // Frame background
    ctx.fillStyle = '#181410';
    ctx.fillRect(0, 0, 384, 256);

    if (img) {
      ctx.drawImage(img, 18, 18, 348, 220);
      ctx.fillStyle = 'rgba(12, 16, 22, 0.55)';
      ctx.fillRect(18, 182, 348, 56);
    } else {
      const grad = ctx.createLinearGradient(0, 0, 384, 256);
      if (theme === 'coast') {
        grad.addColorStop(0, '#0c4a6e');
        grad.addColorStop(1, '#38bdf8');
      } else if (theme === 'noria') {
        grad.addColorStop(0, '#14532d');
        grad.addColorStop(1, '#65a30d');
      } else if (theme === 'food' || theme === 'cafe') {
        grad.addColorStop(0, '#451a03');
        grad.addColorStop(1, '#b45309');
      } else {
        grad.addColorStop(0, '#312113');
        grad.addColorStop(1, '#854d0e');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(18, 18, 348, 220);

      // Decorative Syrian arch silhouette inside artwork
      ctx.fillStyle = 'rgba(255, 248, 232, 0.16)';
      ctx.beginPath();
      ctx.arc(192, 115, 58, Math.PI, 0);
      ctx.lineTo(250, 175);
      ctx.lineTo(134, 175);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = accentColor;
      ctx.beginPath();
      ctx.arc(192, 92, 16, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = '#d9b56c';
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, 370, 242);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px Cairo, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title.slice(0, 24), 192, 198);

    ctx.fillStyle = '#fde68a';
    ctx.font = '600 17px Cairo, sans-serif';
    ctx.fillText(subtitle.slice(0, 30), 192, 224);
  };

  drawFallback();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;

  if (customImageUrl) {
    const img = new Image();
    img.onload = () => {
      drawFallback(img);
      tex.needsUpdate = true;
    };
    img.src = customImageUrl;
  }

  return tex;
}

export function createMenuBoardTexture(
  bizName: string,
  categoryLabel: string,
  accentColor: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#14181e';
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 240);

  ctx.textAlign = 'center';
  ctx.fillStyle = accentColor;
  ctx.font = 'bold 30px Cairo, sans-serif';
  ctx.fillText(`قائمة ${categoryLabel} · ${bizName.slice(0, 18)}`, 256, 48);

  const items =
    categoryLabel === 'مطعم'
      ? ['مشاوي شامية مشكلة .......... $12', 'كبة مقلية ومشوية .............. $8', 'فتوش وتبولة ومقبلات ......... $5', 'عصائر طبيعية وقهوة .......... $3']
      : categoryLabel === 'كافيه'
        ? ['قهوة عربية بالهيل ............ $3', 'إسبريسو ولاتيه مختص ...... $4', 'شاي بالنعناع الشامي ......... $2', 'حلويات شرقية وكيك .......... $5']
        : ['منتجات مختارة وحرفية ...... $15', 'هدايا وتذكارات سورية ........ $10', 'تشكيلة الموسم الجديدة ........ $20', 'عروض خاصة للزوار ............. %20'];

  ctx.fillStyle = '#f1f5f9';
  ctx.font = '600 22px Cairo, sans-serif';
  items.forEach((line, idx) => {
    ctx.fillText(line, 256, 102 + idx * 36);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  grad.addColorStop(0, 'rgba(8, 10, 14, 0.65)');
  grad.addColorStop(0.6, 'rgba(8, 10, 14, 0.24)');
  grad.addColorStop(1, 'rgba(8, 10, 14, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createHouseSignTexture(
  handle: string,
  subtitle: string,
  accentColor: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#181c24';
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 144);

  ctx.fillStyle = '#f8f5ee';
  ctx.font = 'bold 44px Cairo, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(handle.slice(0, 26), 256, 66);

  ctx.fillStyle = accentColor;
  ctx.font = '600 26px Cairo, sans-serif';
  ctx.fillText(subtitle.slice(0, 32), 256, 118);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createBusinessBillboardTexture(
  name: string,
  categoryLabel: string,
  instagram: string,
  accentColor: string,
  maxAnisotropy: number,
  imageDataUrl?: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const drawFrame = (loadedImg?: HTMLImageElement) => {
    const grad = ctx.createLinearGradient(0, 0, 640, 256);
    grad.addColorStop(0, '#131922');
    grad.addColorStop(1, '#1f2937');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 640, 256);

    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 10;
    ctx.strokeRect(8, 8, 624, 240);

    if (loadedImg) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(28, 32, 190, 190, 18);
      ctx.clip();
      ctx.drawImage(loadedImg, 28, 32, 190, 190);
      ctx.restore();
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(28, 32, 190, 190, 18);
      ctx.stroke();
    } else {
      ctx.fillStyle = accentColor;
      ctx.beginPath();
      ctx.roundRect(28, 32, 190, 190, 18);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 68px Cairo, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(name.trim().slice(0, 2) || '★', 123, 128);
    }

    ctx.textAlign = 'right';
    ctx.fillStyle = accentColor;
    ctx.font = 'bold 28px Cairo, sans-serif';
    ctx.fillText(`${categoryLabel} · سوريتنا 3D`, 600, 66);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 46px Cairo, sans-serif';
    ctx.fillText(name.slice(0, 20), 600, 134);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 28px Cairo, sans-serif';
    ctx.fillText(instagram || '@syria.biz', 600, 196);
  };

  drawFrame();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;

  if (imageDataUrl) {
    const img = new Image();
    img.onload = () => {
      drawFrame(img);
      tex.needsUpdate = true;
    };
    img.src = imageDataUrl;
  }

  return tex;
}

export function createGovernorateBadgeTexture(
  title: string,
  countText: string,
  accentColor: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 400;
  canvas.height = 148;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, 400, 148);
  ctx.fillStyle = 'rgba(15, 21, 30, 0.94)';
  ctx.beginPath();
  ctx.roundRect(8, 8, 384, 132, 22);
  ctx.fill();

  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect(8, 8, 384, 132, 22);
  ctx.stroke();

  ctx.fillStyle = '#f8f5ee';
  ctx.font = 'bold 44px Cairo, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 200, 52);

  ctx.fillStyle = accentColor;
  ctx.font = '600 23px Cairo, sans-serif';
  ctx.fillText(countText, 200, 102);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createWaterTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#124e78';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(130, 210, 255, 0.16)';
  ctx.lineWidth = 2;
  for (let y = 12; y < 256; y += 26) {
    ctx.beginPath();
    for (let x = 0; x <= 256; x += 16) {
      const wave = Math.sin((x / 256) * Math.PI * 4 + y) * 4;
      if (x === 0) ctx.moveTo(x, y + wave);
      else ctx.lineTo(x, y + wave);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createStripedAwningTexture(
  accentColor: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  const stripes = 10;
  const stripeW = canvas.width / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? accentColor : '#fffdf7';
    ctx.fillRect(i * stripeW, 0, stripeW + 1, canvas.height);
  }

  // Subtle top-to-bottom fabric shading & crisp lower trim band
  const shade = ctx.createLinearGradient(0, 0, 0, canvas.height);
  shade.addColorStop(0, 'rgba(0,0,0,0.18)');
  shade.addColorStop(0.55, 'rgba(255,255,255,0.06)');
  shade.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = accentColor;
  ctx.fillRect(0, canvas.height - 14, canvas.width, 14);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

