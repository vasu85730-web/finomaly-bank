// Forget the Google account on this device.
const {redirect, cookie} = require('../../lib/core');
module.exports = (req, res) => redirect(res, '/', [cookie(req, 'fnb_sess', '', 0)]);
