// Lets the app import the website's pure helpers from ../lib (quarter dates,
// CSV statement parsing, record categories) via the @shared alias, so the
// deadlines and import rules are the same code on web and in the app.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.watchFolders = [...(config.watchFolders ?? []), path.resolve(__dirname, '../lib')];
module.exports = config;
