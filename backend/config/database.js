const mongoose = require("mongoose");
const path = require("path");

require("dotenv").config({
    path: path.resolve(__dirname, "../.env")
});

const connectDB = async () => {
    try {
        const connection = await mongoose.connect(
            process.env.MONGO_URI,
            {
                dbName: "tenantos_master"
            }
        );

        console.log(
            `MongoDB Connected: ${connection.connection.host}`
        );

        console.log(
            `Master Database: ${connection.connection.name}`
        );

    } catch (error) {
        console.error(
            "MongoDB connection failed:",
            error.message
        );

        process.exit(1);
    }
};

module.exports = connectDB;