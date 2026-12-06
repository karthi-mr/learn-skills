// Validating and uploading files.

export function validateFile(file, { maxBytes = 5 * 1048576, accept = [] } = {}) {
  if (accept.length > 0 && !accept.includes(file.type)) return 'Unsupported file type';
  if (file.size > maxBytes) return `File is too large (max ${maxBytes / 1048576} MB)`;
  return null;
}

export function uploadFile(file, { url, onProgress } = {}) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const form = new FormData();
    form.append('file', file);
    xhr.open('POST', url);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onload = () => {
      if (xhr.status < 400) {
        try {
          resolve(xhr.responseText ? JSON.parse(xhr.responseText) : null);
        } catch (err) {
          reject(err);
        }
      } else {
        reject(new Error(`HTTP ${xhr.status}`));
      }
    };
    xhr.onerror = () => reject(new Error('Network error'));
    xhr.send(form);
  });
}
