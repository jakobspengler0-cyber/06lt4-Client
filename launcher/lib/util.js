module.exports = { err: (msg, code) => Object.assign(new Error(msg), { code }) };
