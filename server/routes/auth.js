const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');
const { User } = require('../models');

const router = express.Router();

router.post('/google', async (req, res) => {
  try {
    const idToken = req.body.credential || req.body.idToken;
    const accessToken = req.body.accessToken;

    if (!idToken && !accessToken) {
      return res.status(400).json({ message: 'Google credential is required' });
    }

    let profile;
    if (idToken) {
      const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
      const ticket = await client.verifyIdToken({
        idToken,
        audience: process.env.GOOGLE_CLIENT_ID
      });
      const payload = ticket.getPayload();
      if (!payload?.email || payload.email_verified !== true) {
        return res.status(401).json({ message: 'Google account email is not verified' });
      }
      profile = { email: payload.email, name: payload.name, picture: payload.picture };
    } else {
      const response = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      if (!response.ok) {
        return res.status(401).json({ message: 'Google authentication failed' });
      }
      const googleProfile = await response.json();
      if (!googleProfile.email || googleProfile.email_verified !== true) {
        return res.status(401).json({ message: 'Google account email is not verified' });
      }
      profile = { email: googleProfile.email, name: googleProfile.name, picture: googleProfile.picture };
    }

    const email = profile.email.toLowerCase();
    if (!email) {
      return res.status(401).json({ message: 'Google authentication failed' });
    }

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(403).json({
        message: 'This Google account is not registered as staff. Use Create Account or ask an Admin to add your Gmail first.'
      });
    }

    const token = jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '12h' });
    return res.json({
      token,
      user: { id: user._id, name: user.name, email: user.email, role: user.role }
    });
  } catch (error) {
    console.error('Google authentication failed:', error);
    return res.status(401).json({ message: 'Google authentication failed' });
  }
});

router.post('/register', async (req, res) => {
  try {
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const allowedRoles = ['admin', 'kitchen', 'waiter'];
    const role = allowedRoles.includes(req.body.role) ? req.body.role : 'waiter';

    if (!name || !email || !password) {
      return res.status(400).json({ message: 'Name, email, and password are required' });
    }
    if (password.length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters' });
    }
    if (req.body.role !== undefined && !allowedRoles.includes(req.body.role)) {
      return res.status(400).json({ message: 'Invalid staff role' });
    }
    if (role === 'admin' && req.body.inviteCode !== process.env.ADMIN_INVITE_CODE) {
      return res.status(403).json({ message: 'Invalid Admin Invite Code. Contact the restaurant owner.' });
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ message: 'An account with this email already exists' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({ name, email, passwordHash, role });
    const token = jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '12h' });

    return res.status(201).json({
      token,
      user: { id: user._id, name: user.name, email: user.email, role: user.role }
    });
  } catch (error) {
    console.error('Registration failed:', error);
    return res.status(500).json({ message: 'Unable to create account' });
  }
});

module.exports = router;
