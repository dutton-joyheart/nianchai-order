const { clearCookie } = require('../../dist');
module.exports = (req, res) => { res.setHeader('Cache-Control', 'no-store'); clearCookie(res); res.status(200).json({ ok: true }); };
