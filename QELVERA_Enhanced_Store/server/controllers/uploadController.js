import { v2 as cloudinary } from 'cloudinary';
import multer from 'multer';
import { AppError, asyncHandler } from '../utils/AppError.js';
cloudinary.config({ cloud_name: process.env.CLOUDINARY_CLOUD_NAME, api_key: process.env.CLOUDINARY_API_KEY, api_secret: process.env.CLOUDINARY_API_SECRET });
export const imageUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 }, fileFilter: (_req, file, cb) => {
  if (!['image/jpeg','image/png','image/webp'].includes(file.mimetype)) return cb(new AppError('Only JPG, PNG or WEBP images are allowed.', 400));
  cb(null, true);
} }).single('image');
export const uploadImage = asyncHandler(async (req, res) => {
  if (!req.file) throw new AppError('Choose an image first.', 400);
  if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) throw new AppError('Image upload is not configured. Add Cloudinary credentials to server/.env.', 503);
  const result = await new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream({ folder: 'qelvera/products', resource_type: 'image' }, (err, value) => err ? reject(err) : resolve(value));
    stream.end(req.file.buffer);
  });
  res.status(201).json({ success: true, image: { url: result.secure_url, publicId: result.public_id } });
});
