const { test } = require('node:test');
const assert = require('node:assert/strict');

test('Sequelize 6 still generates supported UUID v1 and v4 defaults with the patched UUID dependency', () => {
  const { Utils, UUIDV1, UUIDV4 } = require('sequelize');
  assert.match(Utils.toDefaultValue(new UUIDV1()), /^[\da-f]{8}-[\da-f]{4}-1[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i);
  assert.match(Utils.toDefaultValue(new UUIDV4()), /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i);
});

test('updated Nodemailer renders the login verification email without external mail delivery', async t => {
  const nodemailer = require('nodemailer');
  const { sendOTPEmail } = require('../src/services/emailService');
  const actual = nodemailer.createTransport;
  let message;
  const env = { EMAIL_USER: 'qa@example.invalid', EMAIL_PASS: 'synthetic-no-network', EMAIL_HOST:'localhost', EMAIL_PORT:'587' };
  const previous = Object.fromEntries(Object.keys(env).map(k => [k, process.env[k]]));
  Object.assign(process.env, env);
  t.after(() => { for(const [k,v] of Object.entries(previous)) { if(v===undefined) delete process.env[k]; else process.env[k]=v; } });
  t.mock.method(nodemailer, 'createTransport', options => {
    assert.equal(options.host, 'localhost');
    const transport = actual({streamTransport:true, buffer:true});
    return { sendMail: async options => { message = await transport.sendMail(options); } };
  });
  await sendOTPEmail('recipient@example.invalid', 'Synthetic QA', '123456');
  assert.equal(message.envelope.to[0], 'recipient@example.invalid');
  const body = message.message.toString();
  assert.match(body, /Glowy Login Verification Code/);
  assert.match(body, /123456/);
});
