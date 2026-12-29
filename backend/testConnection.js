const connectDB = require("./config/database");

const testConnection = async () => {
    await connectDB();
    process.exit(0);

};

testConnection();