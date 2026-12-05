// Must be imported BEFORE anything from ../../src so env validation sees these values.
process.env.NODE_ENV = "test";
process.env.MONGODB_URI ||= "mongodb://127.0.0.1:27017/ecommerce-test";
process.env.JWT_ACCESS_SECRET = "test-secret-test-secret-test-secret-123456";
process.env.BCRYPT_ROUNDS = "4";
process.env.RAZORPAY_KEY_ID = "rzp_test_unit";
process.env.RAZORPAY_KEY_SECRET = "unit_test_key_secret";
process.env.RAZORPAY_WEBHOOK_SECRET = "unit_test_webhook_secret";
process.env.CORS_ORIGINS = "http://localhost:5173";
process.env.USE_TRANSACTIONS ||= "false";
process.env.LOG_LEVEL = "silent";
process.env.AI_ASSISTANT_ENABLED = "true";
process.env.GEMINI_API_KEY = "test-gemini-key-do-not-leak-123";
process.env.GEMINI_MODEL = "gemini-test-model";
process.env.AI_MAX_INPUT_CHARS = "3000";
process.env.AI_DAILY_MESSAGE_LIMIT = "6";
process.env.AI_RATE_PER_10_MIN = "1000";
