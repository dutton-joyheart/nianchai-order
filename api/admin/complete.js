// 舊介面（已完成 = 已出貨），保留相容：done=true → shipped，false → new
const status = require('./status');
module.exports = (req, res) => {
  if (req.body && typeof req.body === 'object') req.body = { id: req.body.id, status: req.body.done ? 'shipped' : 'new' };
  return status(req, res);
};
