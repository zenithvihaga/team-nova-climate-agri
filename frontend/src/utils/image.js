const MAX_DIM = 1024;
const JPEG_QUALITY = 0.82;
const MAX_PASSTHROUGH_BYTES = 2 * 1024 * 1024;
const PRESERVED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

/**
 * Compresses an uploaded image file on the client so its longest edge is <= 1024px.
 * Preserves JPEG, PNG, and WEBP files <= 2 MB untouched so demo photos hit the AI cache.
 * Returns { file, previewUrl, width, height, sizeBytes }.
 */
export function compressImage(file, maxDim = MAX_DIM) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) {
      reject(new Error('Invalid image file'));
      return;
    }

    if (PRESERVED_IMAGE_TYPES.has(file.type) && file.size <= MAX_PASSTHROUGH_BYTES) {
      resolve({
        file,
        previewUrl: URL.createObjectURL(file),
        width: null,
        height: null,
        sizeBytes: file.size,
      });
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Failed to decode image'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);

        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error('Image compression failed'));
              return;
            }
            const baseName = file.name.replace(/\.[^.]+$/, '') || 'upload';
            const compressedFile = new File([blob], `${baseName}.jpg`, {
              type: 'image/jpeg',
              lastModified: Date.now(),
            });
            const previewUrl = URL.createObjectURL(blob);
            resolve({
              file: compressedFile,
              previewUrl,
              width,
              height,
              sizeBytes: blob.size,
            });
          },
          'image/jpeg',
          JPEG_QUALITY,
        );
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
