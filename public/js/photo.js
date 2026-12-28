import { api } from "./api.js";

const MAX_SIDE = 1600;

/*
  Phone photos are large and can carry the GPS position where they were taken.
  Redrawing one makes it smaller and leaves that hidden information behind.
*/
async function shrink(file) {
  let image;
  try {
    image = await createImageBitmap(file);
  } catch {
    throw new Error("This photo could not be opened. Please try a JPEG or PNG.");
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const context = canvas.getContext("2d");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("This photo could not be read."))), "image/jpeg", 0.85);
  });
}

export async function uploadPhoto(file) {
  return (await api("POST", "/photos", await shrink(file))).id;
}

export const photoUrl = (id) => `/api/photos/${id}`;
