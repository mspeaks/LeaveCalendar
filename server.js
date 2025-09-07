const express = require('express');
const bodyParser = require('body-parser');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 5002;

const managers = [
  { username: 'admin', password: bcrypt.hashSync('admin123', 10) },
  { username: 'manager1', password: bcrypt.hashSync('manager123', 10) },
  { username: 'Dion', password: bcrypt.hashSync('ganggang', 10) }
];

const DATA_FILE = path.join(__dirname, 'blocked-dates.json');
let calendarData = {};

function loadCalendarData() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const data = fs.readFileSync(DATA_FILE, 'utf8');
      const rawData = JSON.parse(data);
      
      // Migrate old format to new format
      calendarData = {};
      for (const [date, value] of Object.entries(rawData)) {
        if (typeof value === 'boolean') {
          // Old format: "2025-08-01": true
          calendarData[date] = {
            blocked: value,
            blockReason: value ? 'policy' : null, // Assume existing blocks are policy
            teachers: []
          };
        } else {
          // New format: ensure blockReason exists and migrate teacher leave types
          calendarData[date] = {
            blocked: value.blocked || false,
            blockReason: value.blockReason || (value.blocked ? 'policy' : null),
            teachers: (value.teachers || []).map(teacher => ({
              ...teacher,
              leaveType: teacher.leaveType || 'full_day' // Default to full_day for existing entries
            }))
          };
        }
      }
    }
  } catch (error) {
    console.error('Error loading calendar data:', error);
    calendarData = {};
  }
}

function saveCalendarData() {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(calendarData, null, 2));
  } catch (error) {
    console.error('Error saving calendar data:', error);
  }
}

app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));
app.use(session({
  secret: 'leave-calendar-secret',
  resave: false,
  saveUninitialized: false
}));

app.use(express.static('public', {
  setHeaders: (res, path) => {
    if (path.endsWith('.js') || path.endsWith('.css')) {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    }
  }
}));

function requireAuth(req, res, next) {
  if (!req.session.isManager) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
}

app.post('/login', async (req, res) => {
  const { username, password } = req.body;
  const manager = managers.find(m => m.username === username);
  
  if (manager && await bcrypt.compare(password, manager.password)) {
    req.session.isManager = true;
    req.session.username = username;
    res.json({ success: true });
  } else {
    res.status(401).json({ error: 'Invalid credentials' });
  }
});

app.post('/logout', (req, res) => {
  req.session.destroy();
  res.json({ success: true });
});

app.get('/api/calendar-data', (req, res) => {
  res.json(calendarData);
});

// Backward compatibility endpoint
app.get('/api/blocked-dates', (req, res) => {
  const blockedDates = {};
  for (const [date, data] of Object.entries(calendarData)) {
    if (data.blocked) {
      blockedDates[date] = true;
    }
  }
  res.json(blockedDates);
});

app.get('/api/check-auth', (req, res) => {
  res.json({ isManager: !!req.session.isManager });
});

app.post('/api/toggle-policy-block', requireAuth, (req, res) => {
  const { date } = req.body;
  if (!calendarData[date]) {
    calendarData[date] = { 
      blocked: false, 
      blockReason: null,
      teachers: [] 
    };
  }
  
  // Toggle policy blocking (not capacity blocking)
  if (calendarData[date].blockReason === 'policy') {
    // If teachers present but removing policy block, check if should be capacity blocked
    const hasFullDayOrAMLeave = calendarData[date].teachers.some(t => 
      t.leaveType === 'full_day' || t.leaveType === 'am_only'
    );
    
    if (hasFullDayOrAMLeave) {
      calendarData[date].blocked = true;
      calendarData[date].blockReason = 'fully_booked';
    } else {
      calendarData[date].blocked = false;
      calendarData[date].blockReason = null;
    }
  } else {
    // Set as policy blocked
    calendarData[date].blocked = true;
    calendarData[date].blockReason = 'policy';
  }
  
  if (!calendarData[date].blocked && calendarData[date].teachers.length === 0) {
    delete calendarData[date];
  }
  
  saveCalendarData();
  res.json({ 
    success: true, 
    blocked: calendarData[date] ? calendarData[date].blocked : false,
    blockReason: calendarData[date] ? calendarData[date].blockReason : null
  });
});

app.post('/api/add-teacher-leave', requireAuth, (req, res) => {
  const { date, teacher, approvedBy, reason, leaveType } = req.body;
  
  if (!calendarData[date]) {
    calendarData[date] = { 
      blocked: false, 
      blockReason: null,
      teachers: [] 
    };
  }
  
  calendarData[date].teachers.push({
    name: teacher,
    approvedBy: approvedBy,
    reason: reason || 'Personal leave',
    leaveType: leaveType || 'full_day' // 'full_day', 'am_only', 'pm_only'
  });
  
  // Auto-block if fully booked (only full day or AM leave triggers fully_booked)
  const hasFullDayOrAMLeave = calendarData[date].teachers.some(t => 
    t.leaveType === 'full_day' || t.leaveType === 'am_only'
  );
  
  if (hasFullDayOrAMLeave) {
    calendarData[date].blocked = true;
    calendarData[date].blockReason = 'fully_booked';
  }
  
  saveCalendarData();
  res.json({ success: true });
});

app.post('/api/remove-teacher-leave', requireAuth, (req, res) => {
  const { date, teacherIndex } = req.body;
  
  if (calendarData[date] && calendarData[date].teachers[teacherIndex]) {
    calendarData[date].teachers.splice(teacherIndex, 1);
    
    // Recalculate fully_booked status based on remaining teachers
    if (calendarData[date].blockReason === 'fully_booked') {
      const hasFullDayOrAMLeave = calendarData[date].teachers.some(t => 
        t.leaveType === 'full_day' || t.leaveType === 'am_only'
      );
      
      if (!hasFullDayOrAMLeave) {
        calendarData[date].blocked = false;
        calendarData[date].blockReason = null;
      }
    }
    
    // Remove empty entries that aren't policy blocked
    if (!calendarData[date].blocked && calendarData[date].teachers.length === 0) {
      delete calendarData[date];
    }
    
    saveCalendarData();
  }
  
  res.json({ success: true });
});

app.get('/api/day-details/:date', (req, res) => {
  const { date } = req.params;
  const dayData = calendarData[date] || { blocked: false, teachers: [] };
  res.json(dayData);
});

app.post('/api/resolve-overbooked-day', requireAuth, (req, res) => {
  const { date, resolutionNote, resolvedBy } = req.body;
  
  if (!date || !resolutionNote || !resolvedBy) {
    return res.status(400).json({ error: 'Date, resolution note, and resolved by are required' });
  }
  
  // Create the date entry if it doesn't exist
  if (!calendarData[date]) {
    calendarData[date] = {
      blocked: false,
      blockReason: null,
      teachers: []
    };
  }
  
  // Add resolution data to the day
  calendarData[date].resolutionNote = resolutionNote;
  calendarData[date].resolvedBy = resolvedBy;
  calendarData[date].resolvedAt = new Date().toISOString();
  
  saveCalendarData();
  res.json({ success: true });
});

app.post('/api/remove-resolution', requireAuth, (req, res) => {
  const { date } = req.body;
  
  if (!date) {
    return res.status(400).json({ error: 'Date is required' });
  }
  
  if (!calendarData[date]) {
    return res.status(404).json({ error: 'Date not found' });
  }
  
  // Remove resolution data from the day
  delete calendarData[date].resolutionNote;
  delete calendarData[date].resolvedBy;
  delete calendarData[date].resolvedAt;
  
  saveCalendarData();
  res.json({ success: true });
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

loadCalendarData();

app.listen(PORT, () => {
  console.log(`Leave Calendar server running on http://104.194.152.203:${PORT}`);
});