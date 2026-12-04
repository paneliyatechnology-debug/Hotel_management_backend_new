/**
 * Multer file upload middleware.
 * Uses memory storage so the upload service can write the file under uploads/.
 */
const multer = require('multer');
const { AppError } = require('../utils/response');
const { HTTP_STATUS } = require('../constants');

const storage = multer.memoryStorage();

const IMAGE_OR_PDF_MIME_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/svg+xml',
  'image/avif',
  'application/pdf',
];

const VIDEO_MIME_TYPES = [
  'video/mp4',
  'video/webm',
  'video/ogg',
  'video/quicktime',
  'video/x-msvideo',
  'video/x-matroska',
  'video/mpeg',
];

const isAllowedImageOrPdf = (mime) =>
  IMAGE_OR_PDF_MIME_TYPES.includes(mime) || mime.startsWith('image/');

const isAllowedVideo = (mime) =>
  VIDEO_MIME_TYPES.includes(mime) || mime.startsWith('video/');

const imageFileFilter = (_req, file, cb) => {
  const mime = String(file.mimetype || '').toLowerCase();

  if (isAllowedImageOrPdf(mime)) {
    cb(null, true);
  } else {
    cb(
      new AppError(
        `Invalid file type '${file.mimetype}'. Only image files (JPEG, PNG, WebP, GIF, SVG, AVIF) or PDF are allowed.`,
        HTTP_STATUS.BAD_REQUEST
      ),
      false
    );
  }
};

const demoVideoFileFilter = (_req, file, cb) => {
  const mime = String(file.mimetype || '').toLowerCase();
  const field = String(file.fieldname || '').toLowerCase();

  if (['video', 'video_file', 'demo_video'].includes(field)) {
    if (isAllowedVideo(mime)) {
      cb(null, true);
      return;
    }
    cb(
      new AppError(
        `Invalid video type '${file.mimetype}'. Allowed: MP4, WebM, OGG, MOV, AVI, MKV, MPEG.`,
        HTTP_STATUS.BAD_REQUEST
      ),
      false
    );
    return;
  }

  if (isAllowedImageOrPdf(mime)) {
    cb(null, true);
  } else {
    cb(
      new AppError(
        `Invalid file type '${file.mimetype}'. Upload an image thumbnail or a video file (MP4, WebM, MOV, etc.).`,
        HTTP_STATUS.BAD_REQUEST
      ),
      false
    );
  }
};

const upload = multer({
  storage,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB per file. The number of files per request is not limited.
  },
  fileFilter: imageFileFilter,
});

const demoVideoUpload = multer({
  storage,
  limits: {
    fileSize: 100 * 1024 * 1024, // 100MB for demo walkthrough videos + thumbnail
  },
  fileFilter: demoVideoFileFilter,
});

/**
 * Middleware that accepts images from 'images', 'images[]', or any field name in form-data.
 */
const uploadRoomImages = (req, res, next) => {
  const handler = upload.any();
  handler(req, res, (err) => {
    if (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return next(
            new AppError('Image file is too large. Maximum size allowed is 10MB.', HTTP_STATUS.BAD_REQUEST)
          );
        }
        return next(new AppError(`Upload error: ${err.message}`, HTTP_STATUS.BAD_REQUEST));
      }
      return next(err);
    }
    next();
  });
};

/**
 * Help Center demo videos: thumbnail images + optional video file (MP4/WebM/etc.).
 */
const uploadDemoVideoMedia = (req, res, next) => {
  const handler = demoVideoUpload.fields([
    { name: 'thumbnail', maxCount: 1 },
    { name: 'thumbnail_image', maxCount: 1 },
    { name: 'video', maxCount: 1 },
    { name: 'video_file', maxCount: 1 },
    { name: 'file', maxCount: 1 },
    { name: 'image', maxCount: 1 },
  ]);
  handler(req, res, (err) => {
    if (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return next(
            new AppError(
              'File is too large. Maximum size allowed is 100MB for demo videos.',
              HTTP_STATUS.BAD_REQUEST
            )
          );
        }
        return next(new AppError(`Upload error: ${err.message}`, HTTP_STATUS.BAD_REQUEST));
      }
      return next(err);
    }
    next();
  });
};

/**
 * Restaurant menu item image upload (single image field).
 */
const uploadRestaurantMenuImage = (req, res, next) => {
  const handler = upload.fields([
    { name: 'image', maxCount: 1 },
    { name: 'file', maxCount: 1 },
    { name: 'photo', maxCount: 1 },
  ]);
  handler(req, res, (err) => {
    if (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return next(
            new AppError('Image file is too large. Maximum size allowed is 10MB.', HTTP_STATUS.BAD_REQUEST)
          );
        }
        return next(new AppError(`Upload error: ${err.message}`, HTTP_STATUS.BAD_REQUEST));
      }
      return next(err);
    }
    next();
  });
};

module.exports = {
  uploadRoomImages,
  uploadDemoVideoMedia,
  uploadRestaurantMenuImage,
};
