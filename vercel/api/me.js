const {send, readSession, isOwner} = require('../lib/core');
module.exports = (req, res) => {
  const u = readSession(req);
  if (!u) return send(res, 401, {signedIn: false});
  send(res, 200, {signedIn: true, id: u.uid, name: u.name, email: u.email, avatarUrl: u.picture || null, isOwner: isOwner(u), canEdit: true});
};
