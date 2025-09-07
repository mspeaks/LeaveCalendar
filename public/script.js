let isLoggedIn = false;
let calendarData = {};
let currentSelectedDate = null;

const months = [
    'September 2025', 'October 2025', 'November 2025', 'December 2025'
];

const monthNumbers = [8, 9, 10, 11]; // 0-indexed months
const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

async function login(event) {
    event.preventDefault();
    
    const username = document.getElementById('username-input').value;
    const password = document.getElementById('password-input').value;
    
    try {
        const response = await fetch('/login', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ username, password })
        });
        
        if (response.ok) {
            isLoggedIn = true;
            document.getElementById('username').textContent = username;
            document.getElementById('login-section').style.display = 'none';
            document.getElementById('user-info').style.display = 'flex';
            document.getElementById('public-info').style.display = 'none';
            document.getElementById('login-error').style.display = 'none';
            document.getElementById('view-instructions').style.display = 'none';
            document.getElementById('manager-instructions').style.display = 'block';
            
            renderCalendar();
        } else {
            document.getElementById('login-error').textContent = 'Invalid credentials';
            document.getElementById('login-error').style.display = 'block';
        }
    } catch (error) {
        document.getElementById('login-error').textContent = 'Login failed';
        document.getElementById('login-error').style.display = 'block';
    }
}

async function logout() {
    try {
        await fetch('/logout', { method: 'POST' });
        isLoggedIn = false;
        document.getElementById('user-info').style.display = 'none';
        document.getElementById('public-info').style.display = 'block';
        document.getElementById('username-input').value = '';
        document.getElementById('password-input').value = '';
        document.getElementById('view-instructions').style.display = 'block';
        document.getElementById('manager-instructions').style.display = 'none';
        renderCalendar();
    } catch (error) {
        console.error('Logout failed:', error);
    }
}

function showLogin() {
    document.getElementById('login-section').style.display = 'block';
}

function hideLogin() {
    document.getElementById('login-section').style.display = 'none';
    document.getElementById('login-error').style.display = 'none';
}

async function loadCalendarData() {
    try {
        const response = await fetch('/api/calendar-data');
        if (response.ok) {
            calendarData = await response.json();
        }
    } catch (error) {
        console.error('Failed to load calendar data:', error);
    }
}

async function showDayDetails(dateStr) {
    currentSelectedDate = dateStr;
    try {
        const response = await fetch(`/api/day-details/${dateStr}`);
        if (response.ok) {
            const dayData = await response.json();
            displayDayDetails(dateStr, dayData);
        }
    } catch (error) {
        console.error('Failed to load day details:', error);
    }
}

function displayDayDetails(dateStr, dayData) {
    const modal = document.getElementById('day-details-modal');
    const title = document.getElementById('modal-date-title');
    const statusDiv = document.getElementById('day-status');
    const teachersContainer = document.getElementById('teachers-container');
    const managerActions = document.getElementById('manager-actions');
    const toggleBtn = document.getElementById('toggle-block-btn');
    
    // Format date for display
    const date = new Date(dateStr + 'T00:00:00');
    const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
    title.textContent = date.toLocaleDateString('en-US', options);
    
    // Show status with specific reasons
    const isOverbookedDay = isOverbooked(dayData);
    statusDiv.className = isOverbookedDay ? 'status-info blocked' : 
                         dayData.blocked ? 'status-info blocked' : 'status-info';
    
    if (isOverbookedDay) {
        if (dayData.resolutionNote) {
            statusDiv.innerHTML = '✅ <strong>Resolved</strong><br>Conflicts have been addressed';
        } else {
            statusDiv.innerHTML = '🚨 <strong>Overbooked</strong><br>Multiple conflicting leave requests detected';
        }
    } else if (dayData.blocked) {
        if (dayData.blockReason === 'policy') {
            statusDiv.innerHTML = '📜 <strong>Policy Restricted</strong><br>This date is blocked due to term schedule (first/final weeks)';
        } else if (dayData.blockReason === 'fully_booked') {
            statusDiv.innerHTML = '📅 <strong>Fully Booked</strong><br>Full day or AM leave already taken';
        } else {
            statusDiv.innerHTML = '❌ <strong>Blocked</strong><br>Leave requests will not be approved';
        }
    } else {
        statusDiv.innerHTML = '✅ <strong>Available</strong><br>Leave requests may be approved for this date';
    }
    
    // Show teachers
    if (dayData.teachers && dayData.teachers.length > 0) {
        teachersContainer.innerHTML = dayData.teachers.map((teacher, index) => {
            const leaveTypeDisplay = teacher.leaveType ? 
                (teacher.leaveType === 'full_day' ? 'Full Day' : 
                 teacher.leaveType === 'am_only' ? 'AM Only' : 
                 teacher.leaveType === 'pm_only' ? 'PM Only' : 'Full Day') : 'Full Day';
            
            return `
                <div class="teacher-item">
                    <div class="teacher-info">
                        <h5>${teacher.name} (${leaveTypeDisplay})</h5>
                        <p>Approved by: ${teacher.approvedBy}</p>
                        <p>Reason: ${teacher.reason}</p>
                    </div>
                    ${isLoggedIn ? `<button class="remove-teacher" onclick="removeTeacher('${dateStr}', ${index})">Remove</button>` : ''}
                </div>
            `;
        }).join('');
    } else {
        teachersContainer.innerHTML = '<div class="no-teachers">No teachers on leave this day</div>';
    }
    
    // Show resolution note if it exists
    const resolutionContainer = document.getElementById('resolution-container');
    if (dayData.resolutionNote && isOverbookedDay) {
        const date = dayData.resolvedAt ? new Date(dayData.resolvedAt).toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        }) : 'Unknown date';
        
        const removeResolutionBtn = isLoggedIn ? 
            `<button class="remove-resolution-btn" onclick="removeResolution()">Remove Resolution</button>` : '';
        
        resolutionContainer.innerHTML = `
            <div class="resolution-note">
                <div class="resolution-header">
                    <h4>Resolution:</h4>
                    ${removeResolutionBtn}
                </div>
                <p>${dayData.resolutionNote}</p>
                <div class="resolution-meta">
                    <small>Resolved by ${dayData.resolvedBy || 'Unknown'} on ${date}</small>
                </div>
            </div>
        `;
        resolutionContainer.style.display = 'block';
    } else {
        resolutionContainer.style.display = 'none';
    }
    
    // Show manager actions
    if (isLoggedIn) {
        managerActions.style.display = 'block';
        const toggleBtn = document.getElementById('toggle-policy-btn');
        
        // Add resolve issue button for overbooked days
        let existingResolveBtn = document.getElementById('resolve-issue-btn');
        if (isOverbookedDay && !dayData.resolutionNote) {
            if (!existingResolveBtn) {
                const resolveBtn = document.createElement('button');
                resolveBtn.id = 'resolve-issue-btn';
                resolveBtn.className = 'resolve-btn';
                resolveBtn.textContent = 'Resolve Issue';
                resolveBtn.onclick = () => showResolveIssueForm();
                managerActions.insertBefore(resolveBtn, toggleBtn);
            }
        } else if (existingResolveBtn) {
            existingResolveBtn.remove();
        }
        
        
        if (dayData.blockReason === 'policy') {
            toggleBtn.textContent = 'Remove Policy Block';
            toggleBtn.className = 'toggle-btn unblock';
        } else if (dayData.blockReason === 'fully_booked') {
            toggleBtn.textContent = 'Cannot Override (Fully Booked)';
            toggleBtn.className = 'toggle-btn disabled';
            toggleBtn.disabled = true;
        } else {
            toggleBtn.textContent = 'Add Policy Block';
            toggleBtn.className = 'toggle-btn';
            toggleBtn.disabled = false;
        }
    } else {
        managerActions.style.display = 'none';
    }
    
    modal.style.display = 'flex';
}

function closeDayDetails() {
    document.getElementById('day-details-modal').style.display = 'none';
    currentSelectedDate = null;
}

function showAddTeacherForm() {
    document.getElementById('add-teacher-modal').style.display = 'flex';
}

function closeAddTeacherForm() {
    document.getElementById('add-teacher-modal').style.display = 'none';
    document.getElementById('teacher-name').value = '';
    document.getElementById('approved-by').value = '';
    document.getElementById('leave-reason').value = '';
    document.getElementById('leave-type').value = 'full_day';
}

function showResolveIssueForm() {
    document.getElementById('resolve-issue-modal').style.display = 'flex';
}

function closeResolveIssueForm() {
    document.getElementById('resolve-issue-modal').style.display = 'none';
    document.getElementById('resolution-note').value = '';
    document.getElementById('resolved-by').value = '';
}


async function submitResolution(event) {
    event.preventDefault();
    
    const note = document.getElementById('resolution-note').value.trim();
    const resolvedBy = document.getElementById('resolved-by').value.trim();
    
    if (!note || !resolvedBy) {
        alert('Please provide both resolution notes and your name.');
        return;
    }
    
    try {
        const response = await fetch('/api/resolve-overbooked-day', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                date: currentSelectedDate,
                resolutionNote: note,
                resolvedBy: resolvedBy
            })
        });
        
        if (response.ok) {
            closeResolveIssueForm();
            await loadCalendarData();
            await showDayDetails(currentSelectedDate);
            renderCalendar();
        } else {
            alert('Failed to save resolution. Please try again.');
        }
    } catch (error) {
        console.error('Failed to submit resolution:', error);
        alert('Failed to save resolution. Please try again.');
    }
}

async function removeResolution() {
    if (!confirm('Are you sure you want to remove this resolution? The day will revert to showing as overbooked.')) {
        return;
    }
    
    try {
        const response = await fetch('/api/remove-resolution', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                date: currentSelectedDate
            })
        });
        
        if (response.ok) {
            await loadCalendarData();
            await showDayDetails(currentSelectedDate);
            renderCalendar();
        } else {
            alert('Failed to remove resolution. Please try again.');
        }
    } catch (error) {
        console.error('Failed to remove resolution:', error);
        alert('Failed to remove resolution. Please try again.');
    }
}

async function addTeacherLeave(event) {
    event.preventDefault();
    
    const teacherName = document.getElementById('teacher-name').value;
    const approvedBy = document.getElementById('approved-by').value;
    const reason = document.getElementById('leave-reason').value || 'Personal leave';
    const leaveType = document.getElementById('leave-type').value;
    
    try {
        const response = await fetch('/api/add-teacher-leave', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                date: currentSelectedDate,
                teacher: teacherName,
                approvedBy: approvedBy,
                reason: reason,
                leaveType: leaveType
            })
        });
        
        if (response.ok) {
            closeAddTeacherForm();
            await loadCalendarData();
            await showDayDetails(currentSelectedDate);
            renderCalendar();
        }
    } catch (error) {
        console.error('Failed to add teacher leave:', error);
    }
}

async function removeTeacher(dateStr, teacherIndex) {
    if (!confirm('Remove this teacher leave entry?')) return;
    
    try {
        const response = await fetch('/api/remove-teacher-leave', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                date: dateStr,
                teacherIndex: teacherIndex
            })
        });
        
        if (response.ok) {
            await loadCalendarData();
            await showDayDetails(dateStr);
            renderCalendar();
        }
    } catch (error) {
        console.error('Failed to remove teacher leave:', error);
    }
}

async function togglePolicyBlock() {
    if (!currentSelectedDate) return;
    
    const dayData = calendarData[currentSelectedDate];
    if (dayData && dayData.blockReason === 'fully_booked') {
        alert('Cannot override policy block - this date is fully booked. Remove teacher leave first.');
        return;
    }
    
    try {
        const response = await fetch('/api/toggle-policy-block', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ date: currentSelectedDate })
        });
        
        if (response.ok) {
            await loadCalendarData();
            await showDayDetails(currentSelectedDate);
            renderCalendar();
        }
    } catch (error) {
        console.error('Failed to toggle policy block:', error);
    }
}

function getDaysInMonth(year, month) {
    return new Date(year, month + 1, 0).getDate();
}

function getFirstDayOfMonth(year, month) {
    return new Date(year, month, 1).getDay();
}

function formatDate(year, month, day) {
    return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function isToday(year, month, day) {
    const today = new Date();
    return today.getFullYear() === year && 
           today.getMonth() === month && 
           today.getDate() === day;
}

function isOverbooked(dayData) {
    if (!dayData || !dayData.teachers || dayData.teachers.length === 0) return false;
    
    // Count different leave types
    let fullDayCount = 0;
    let amOnlyCount = 0;
    let pmOnlyCount = 0;
    
    dayData.teachers.forEach(teacher => {
        switch (teacher.leaveType) {
            case 'full_day':
                fullDayCount++;
                break;
            case 'am_only':
                amOnlyCount++;
                break;
            case 'pm_only':
                pmOnlyCount++;
                break;
            default:
                fullDayCount++; // Default to full day
                break;
        }
    });
    
    // Overbooked conditions:
    // 1. More than one full-day leave
    // 2. Full-day leave + any other leave
    // 3. More than one AM or PM leave (multiple teachers can't share same half-day)
    return (fullDayCount > 1) || 
           (fullDayCount > 0 && (amOnlyCount > 0 || pmOnlyCount > 0)) ||
           (amOnlyCount > 1) ||
           (pmOnlyCount > 1);
}

function renderMonth(monthIndex) {
    const year = 2025;
    const month = monthNumbers[monthIndex];
    const monthName = months[monthIndex];
    
    const daysInMonth = getDaysInMonth(year, month);
    const firstDay = getFirstDayOfMonth(year, month);
    const daysInPrevMonth = getDaysInMonth(year, month - 1);
    
    let html = `
        <div class="month">
            <div class="month-header">${monthName}</div>
            <div class="weekdays">
                ${weekdays.map(day => `<div class="weekday">${day}</div>`).join('')}
            </div>
            <div class="days">
    `;
    
    // Previous month's trailing days
    for (let i = firstDay - 1; i >= 0; i--) {
        const day = daysInPrevMonth - i;
        html += `<div class="day other-month">${day}</div>`;
    }
    
    // Current month's days
    for (let day = 1; day <= daysInMonth; day++) {
        const dateStr = formatDate(year, month, day);
        const dayData = calendarData[dateStr];
        const isBlocked = dayData && dayData.blocked;
        const hasTeachers = dayData && dayData.teachers && dayData.teachers.length > 0;
        const isTodayDate = isToday(year, month, day);
        const isOverbookedDay = isOverbooked(dayData);
        
        let classes = 'day';
        if (isTodayDate) classes += ' today';
        if (isOverbookedDay) {
            classes += ' overbooked';
            if (dayData.resolutionNote) {
                classes += ' resolved-overbooked';
            }
        } else if (isBlocked) {
            classes += ' blocked';
        }
        if (hasTeachers) classes += ' has-teachers';
        
        const clickHandler = `showDayDetails('${dateStr}')`;
        const contextHandler = isLoggedIn ? `oncontextmenu="event.preventDefault(); showAddTeacherForm(); currentSelectedDate='${dateStr}';"` : '';
        
        // Add title tooltip showing block reason or overbooked status
        let titleText = '';
        if (dayData) {
            if (isOverbookedDay) {
                if (dayData.resolutionNote) {
                    titleText = 'Overbooked but resolved ✓ - conflicts have been addressed';
                } else {
                    titleText = 'Overbooked! Multiple conflicting leave requests';
                }
            } else if (dayData.blockReason === 'policy') {
                titleText = 'Policy restricted (first/final weeks of term)';
            } else if (dayData.blockReason === 'fully_booked') {
                titleText = 'Fully booked (full day or AM leave taken)';
            } else if (hasTeachers) {
                const leaveTypes = dayData.teachers.map(t => {
                    const type = t.leaveType === 'full_day' ? 'Full Day' : 
                                t.leaveType === 'am_only' ? 'AM' : 
                                t.leaveType === 'pm_only' ? 'PM' : 'Full Day';
                    return `${t.name} (${type})`;
                }).join(', ');
                titleText = `Teachers on leave: ${leaveTypes}`;
            }
        }
        
        html += `<div class="${classes}" onclick="${clickHandler}" ${contextHandler} title="${titleText}">${day}</div>`;
    }
    
    // Next month's leading days
    const totalCells = Math.ceil((firstDay + daysInMonth) / 7) * 7;
    const remainingCells = totalCells - (firstDay + daysInMonth);
    for (let day = 1; day <= remainingCells; day++) {
        html += `<div class="day other-month">${day}</div>`;
    }
    
    html += `
            </div>
        </div>
    `;
    
    return html;
}

function renderCalendar() {
    const container = document.getElementById('calendar-container');
    container.innerHTML = months.map((_, index) => renderMonth(index)).join('');
}

// Close modals when clicking outside
window.addEventListener('click', (event) => {
    const dayModal = document.getElementById('day-details-modal');
    const teacherModal = document.getElementById('add-teacher-modal');
    const resolveModal = document.getElementById('resolve-issue-modal');
    
    if (event.target === dayModal) {
        closeDayDetails();
    }
    if (event.target === teacherModal) {
        closeAddTeacherForm();
    }
    if (event.target === resolveModal) {
        closeResolveIssueForm();
    }
});

// Initialize
document.addEventListener('DOMContentLoaded', async () => {
    await loadCalendarData();
    renderCalendar();
});