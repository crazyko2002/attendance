import { useState, useEffect, useRef, useCallback } from 'react';
import { StyleSheet, Text, View, TouchableOpacity, TextInput, ScrollView, Modal, Alert, Share, Keyboard, TouchableWithoutFeedback } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView, Swipeable } from 'react-native-gesture-handler';

// Types
interface Student {
  id: string;
  name: string;
  seatNumber?: number;
  classroomId?: string;  // Links student to a classroom
  classCode?: string;     // Original class code (e.g. 1A, 2B)
}

interface ClassInfo {
  id: string;
  name: string;
  date: string;
}

interface AttendanceRecord {
  studentId: string;
  present: boolean;
}

// Storage Keys
const STORAGE_CLASSES = 'attendance_classes';
const STORAGE_STUDENTS = 'attendance_students';
const STORAGE_RECORDS = 'attendance_records';
const STORAGE_HOLIDAY_STUDENTS = 'attendance_holiday_students';
const STORAGE_HOLIDAY_RECORDS = 'attendance_holiday_records';

// Default data - now with classroom linkage
const defaultClasses: ClassInfo[] = [
  { id: 'default_1', name: '示範教室', date: '2026-03-31' },
];

const defaultStudents: Student[] = [
  { id: '1', name: '張三', seatNumber: 1, classroomId: 'default_1' },
  { id: '2', name: '李四', seatNumber: 2, classroomId: 'default_1' },
  { id: '3', name: '王五', seatNumber: 3, classroomId: 'default_1' },
  { id: '4', name: '陳六', seatNumber: 4, classroomId: 'default_1' },
  { id: '5', name: '林七', seatNumber: 5, classroomId: 'default_1' },
  { id: '6', name: '黃八', seatNumber: 6, classroomId: 'default_1' },
];

// Seating config
const SEATS_PER_ROW = 6;
const TOTAL_SEATS = 36; // 6x6 grid

export default function App() {
  // State
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedClass, setSelectedClass] = useState<ClassInfo | null>(null);
  const [attendance, setAttendance] = useState<Map<string, boolean>>(new Map());
  const [viewMode, setViewMode] = useState<'list' | 'seating'>('list');
  const [holidayMode, setHolidayMode] = useState(false); // Holiday mode - just import
  const [holidayStudents, setHolidayStudents] = useState<Student[]>([]);
  const [holidayAttendance, setHolidayAttendance] = useState<Map<string, boolean>>(new Map());
  const [editMode, setEditMode] = useState(false); // For seat assignment mode

  // Modals
  const [showAddStudent, setShowAddStudent] = useState(false);
  const [showAddClass, setShowAddClass] = useState(false);
  const [showStudentPicker, setShowStudentPicker] = useState(false);
  const [showClassManager, setShowClassManager] = useState(false);
  const [showSeatMovePicker, setShowSeatMovePicker] = useState(false); // For move/swap
  const [editingClass, setEditingClass] = useState<ClassInfo | null>(null);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [selectedSeat, setSelectedSeat] = useState<number | null>(null);
  const [movingStudent, setMovingStudent] = useState<Student | null>(null); // Student being moved
  const [movingFromSeat, setMovingFromSeat] = useState<number | null>(null); // Which seat they're moving FROM
  const [newStudentName, setNewStudentName] = useState('');
  const [newStudentSeat, setNewStudentSeat] = useState('');
  const [editStudentName, setEditStudentName] = useState('');
  const [editStudentSeat, setEditStudentSeat] = useState('');
  const [newClassName, setNewClassName] = useState('');
  const [editClassName, setEditClassName] = useState('');

  // Filter students for current classroom - defined early so getAttendanceRate can use it
  const studentsForCurrentClass = selectedClass
    ? students.filter(s => s.classroomId === selectedClass.id)
    : (students || []);

  // Handle long press to move a student (simpler than drag & drop)
  const handleMoveStudent = (student: Student, fromSeat: number | null) => {
    if (!editMode) return;
    setMovingStudent(student);
    setMovingFromSeat(fromSeat);
    setShowSeatMovePicker(true);
  };

  // Confirm move to a target seat
  const confirmMoveToSeat = async (targetSeat: number) => {
    if (!movingStudent) return;

    const studentAtTarget = students.find(s => s.seatNumber === targetSeat && s.classroomId === selectedClass?.id);
    let updatedStudents = [...students];

    if (studentAtTarget && movingFromSeat !== null) {
      // Swap
      updatedStudents = updatedStudents.map(s => {
        if (s.id === studentAtTarget.id) return { ...s, seatNumber: movingFromSeat };
        if (s.id === movingStudent.id) return { ...s, seatNumber: targetSeat };
        return s;
      });
    } else {
      // Move only
      updatedStudents = updatedStudents.map(s =>
        s.id === movingStudent.id ? { ...s, seatNumber: targetSeat } : s
      );
    }

    await saveStudents(updatedStudents);
    setShowSeatMovePicker(false);
    setMovingStudent(null);
    setMovingFromSeat(null);
  };

  // Load data on mount
  useEffect(() => {
    loadData();
  }, []);
  
  const loadData = async () => {
    try {
      const [storedClasses, storedStudents, storedAttendance, storedHolidayStudents, storedHolidayRecords] = await Promise.all([
        AsyncStorage.getItem(STORAGE_CLASSES),
        AsyncStorage.getItem(STORAGE_STUDENTS),
        AsyncStorage.getItem(STORAGE_RECORDS),
        AsyncStorage.getItem(STORAGE_HOLIDAY_STUDENTS),
        AsyncStorage.getItem(STORAGE_HOLIDAY_RECORDS),
      ]);
      
      if (storedClasses) {
        setClasses(JSON.parse(storedClasses));
      } else {
        setClasses(defaultClasses);
        await AsyncStorage.setItem(STORAGE_CLASSES, JSON.stringify(defaultClasses));
      }
      
      if (storedStudents) {
        setStudents(JSON.parse(storedStudents));
      } else {
        setStudents(defaultStudents);
        await AsyncStorage.setItem(STORAGE_STUDENTS, JSON.stringify(defaultStudents));
      }
      
      if (storedAttendance) {
        const parsed = JSON.parse(storedAttendance);
        setAttendance(new Map(parsed.map((r: AttendanceRecord) => [r.studentId, r.present])));
      }
      
      // Load holiday mode data
      if (storedHolidayStudents) {
        setHolidayStudents(JSON.parse(storedHolidayStudents));
      }
      
      if (storedHolidayRecords) {
        const parsed = JSON.parse(storedHolidayRecords);
        setHolidayAttendance(new Map(parsed.map((r: AttendanceRecord) => [r.studentId, r.present])));
      }
    } catch (e) {
      console.error('Failed to load data', e);
    }
  };
  
  const saveStudents = async (newStudents: Student[]) => {
    try {
      await AsyncStorage.setItem(STORAGE_STUDENTS, JSON.stringify(newStudents));
      setStudents(newStudents);
    } catch (e) {
      console.error('Failed to save students', e);
    }
  };
  
  const saveClasses = async (newClasses: ClassInfo[]) => {
    try {
      await AsyncStorage.setItem(STORAGE_CLASSES, JSON.stringify(newClasses));
      setClasses(newClasses);
    } catch (e) {
      console.error('Failed to save classes', e);
    }
  };
  
  const saveAttendance = async (records: AttendanceRecord[]) => {
    try {
      await AsyncStorage.setItem(STORAGE_RECORDS, JSON.stringify(records));
    } catch (e) {
      console.error('Failed to save attendance', e);
    }
  };
  
  const saveHolidayStudents = async (newStudents: Student[]) => {
    try {
      await AsyncStorage.setItem(STORAGE_HOLIDAY_STUDENTS, JSON.stringify(newStudents));
      setHolidayStudents(newStudents);
    } catch (e) {
      console.error('Failed to save holiday students', e);
    }
  };
  
  const saveHolidayAttendance = async (records: AttendanceRecord[]) => {
    try {
      await AsyncStorage.setItem(STORAGE_HOLIDAY_RECORDS, JSON.stringify(records));
    } catch (e) {
      console.error('Failed to save holiday attendance', e);
    }
  };
  
  const selectClass = (cls: ClassInfo) => {
    setSelectedClass(cls);
    const classStudents = students.filter(s => s.classroomId === cls.id);
    const newMap = new Map<string, boolean>();
    classStudents.forEach(s => newMap.set(s.id, false));
    setAttendance(newMap);
  };
  
  const toggleAttendance = (studentId: string) => {
    const newMap = new Map(attendance);
    newMap.set(studentId, !newMap.get(studentId));
    setAttendance(newMap);
    
    const records: AttendanceRecord[] = Array.from(newMap.entries()).map(([studentId, present]) => ({
      studentId,
      present,
    }));
    saveAttendance(records);
  };
  
  const toggleHolidayAttendance = (studentId: string) => {
    const newMap = new Map(holidayAttendance);
    newMap.set(studentId, !newMap.get(studentId));
    setHolidayAttendance(newMap);
    
    const records: AttendanceRecord[] = Array.from(newMap.entries()).map(([studentId, present]) => ({
      studentId,
      present,
    }));
    saveHolidayAttendance(records);
  };
  
  const getAttendanceRate = () => {
    if (studentsForCurrentClass.length === 0) return 0;
    const present = studentsForCurrentClass.filter(s => attendance.get(s.id)).length;
    return Math.round((present / studentsForCurrentClass.length) * 100);
  };
  
  // Add Student
  const handleAddStudent = async () => {
    if (!newStudentName.trim()) {
      Alert.alert('錯誤', '請輸入學生姓名');
      return;
    }

    // Find next available seat in current classroom
    const usedSeats = studentsForCurrentClass.map(s => s.seatNumber).filter(Boolean);
    let nextSeat = 1;
    while (usedSeats.includes(nextSeat) && nextSeat <= TOTAL_SEATS) {
      nextSeat++;
    }

    const newStudent: Student = {
      id: Date.now().toString(),
      name: newStudentName.trim(),
      seatNumber: newStudentSeat ? parseInt(newStudentSeat) : (nextSeat <= TOTAL_SEATS ? nextSeat : undefined),
      classroomId: selectedClass?.id,
    };

    const newStudents = [...students, newStudent];
    await saveStudents(newStudents);

    setNewStudentName('');
    setNewStudentSeat('');
    setEditingStudent(null);
    setShowAddStudent(false);
    Alert.alert('成功', `${newStudent.name} 已加入`);
  };
  
  // Delete Student
  const handleDeleteStudent = (id: string, name: string) => {
    Alert.alert('確認刪除', `刪除 ${name}？`, [
      { text: '取消', style: 'cancel' },
      { text: '刪除', style: 'destructive', onPress: async () => {
        const newStudents = students.filter(s => s.id !== id);
        await saveStudents(newStudents);
      }},
    ]);
  };
  
  // Add Class
  const handleAddClass = async () => {
    if (!newClassName.trim()) {
      Alert.alert('錯誤', '請輸入班別名稱');
      return;
    }
    
    const newClass: ClassInfo = {
      id: Date.now().toString(),
      name: newClassName.trim(),
      date: new Date().toISOString().split('T')[0],
    };
    
    const newClasses = [...classes, newClass];
    await saveClasses(newClasses);
    
    setNewClassName('');
    setShowAddClass(false);
    Alert.alert('成功', `${newClass.name} 已建立`);
  };
  
  // Edit Class
  const handleEditClass = (cls: ClassInfo) => {
    setEditingClass(cls);
    setEditClassName(cls.name);
    setShowClassManager(false);
    setShowAddClass(true); // Reuse add modal
  };
  
  const handleSaveClassEdit = async () => {
    if (!editingClass || !editClassName.trim()) {
      Alert.alert('錯誤', '請輸入班別名稱');
      return;
    }
    
    const newClasses = classes.map(c => 
      c.id === editingClass.id ? { ...c, name: editClassName.trim() } : c
    );
    await saveClasses(newClasses);
    
    if (selectedClass?.id === editingClass.id) {
      setSelectedClass({ ...selectedClass, name: editClassName.trim() });
    }
    
    setEditingClass(null);
    setEditClassName('');
    setShowAddClass(false);
    Alert.alert('成功', `已改為「${editClassName.trim()}」`);
  };
  
  // Delete Class
  const handleDeleteClass = (cls: ClassInfo) => {
    Alert.alert('確認刪除', `刪除班別「${cls.name}」？\n\n注意：學生資料將保留。`, [
      { text: '取消', style: 'cancel' },
      { text: '刪除', style: 'destructive', onPress: async () => {
        const newClasses = classes.filter(c => c.id !== cls.id);
        await saveClasses(newClasses);
        
        // If deleted selected class, select first available
        if (selectedClass?.id === cls.id) {
          setSelectedClass(newClasses.length > 0 ? newClasses[0] : null);
        }
        
        setShowClassManager(false);
        Alert.alert('已刪除', `「${cls.name}」已刪除`);
      }},
    ]);
  };
  
  // Open edit student modal
  const handleOpenEditStudent = (student: Student) => {
    setEditingStudent(student);
    setEditStudentName(student.name);
    setEditStudentSeat(student.seatNumber?.toString() || '');
    setShowAddStudent(true);
  };
  
  // Save edited student
  const handleSaveEditStudent = async () => {
    if (!editingStudent || !editStudentName.trim()) {
      Alert.alert('錯誤', '請輸入學生姓名');
      return;
    }
    
    const newStudents = students.map(s => 
      s.id === editingStudent.id ? { 
        ...s, 
        name: editStudentName.trim(),
        seatNumber: editStudentSeat ? parseInt(editStudentSeat) : undefined
      } : s
    );
    
    await saveStudents(newStudents);
    
    setEditingStudent(null);
    setEditStudentName('');
    setEditStudentSeat('');
    setShowAddStudent(false);
    Alert.alert('成功', '學生資料已更新');
  };
  
  // Create swipeable student item - iOS style
  const SwipeableStudentItem = ({ student }: { student: Student }) => {
    const swipeableRef = useRef<Swipeable>(null);
    const isPresent = attendance.get(student.id);
    
    const renderRightActions = () => {
      return (
        <View style={styles.swipeRightActions}>
          <TouchableOpacity 
            style={styles.swipeActionBtn}
            onPress={() => {
              swipeableRef.current?.close();
              handleOpenEditStudent(student);
            }}
          >
            <Text style={styles.swipeActionEmoji}>✏️</Text>
            <Text style={styles.swipeActionText}>編輯</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.swipeActionBtn, styles.swipeActionDelete]}
            onPress={() => {
              swipeableRef.current?.close();
              handleDeleteStudent(student.id, student.name);
            }}
          >
            <Text style={styles.swipeActionEmoji}>🗑️</Text>
            <Text style={[styles.swipeActionText, styles.swipeActionTextDelete]}>刪除</Text>
          </TouchableOpacity>
        </View>
      );
    };
    
    return (
      <Swipeable
        ref={swipeableRef}
        friction={2}
        rightThreshold={80}
        renderRightActions={renderRightActions}
        overshootRight={false}
        overshootLeft={false}
      >
        <TouchableOpacity
          style={[styles.swipeableCard, isPresent && styles.studentPresent]}
          onPress={() => toggleAttendance(student.id)}
          activeOpacity={0.9}
        >
          <View style={styles.studentItemContent}>
            <View style={styles.studentInfo}>
              <View style={styles.seatBadgeContainer}>
                <Text style={styles.seatBadge}>{student.seatNumber || '-'}</Text>
              </View>
              <Text style={[styles.studentName, isPresent && styles.studentNamePresent]}>
                {student.name}
              </Text>
            </View>
            <View style={styles.statusContainer}>
              <Text style={[styles.status, isPresent && styles.statusPresent]}>
                {isPresent ? '✅' : '⏳'}
              </Text>
            </View>
          </View>
        </TouchableOpacity>
      </Swipeable>
    );
  };
  
  // Assign student to seat via picker
  const handleSeatPress = (seatNum: number) => {
    setSelectedSeat(seatNum);
    setShowStudentPicker(true);
  };
  
  const assignStudentToSeat = async (studentId: string) => {
    // Remove this student from their current seat
    const updatedStudents = students.map(s => {
      if (s.id === studentId) {
        return { ...s, seatNumber: selectedSeat || undefined };
      }
      return s;
    });
    
    // If there's already a student at this seat, swap or remove?
    // For simplicity, just reassign
    await saveStudents(updatedStudents);
    setShowStudentPicker(false);
    setSelectedSeat(null);
  };
  
  const removeStudentFromSeat = async (seatNum: number) => {
    const studentAtSeat = students.find(s => s.seatNumber === seatNum);
    if (studentAtSeat) {
      const updatedStudents = students.map(s => 
        s.id === studentAtSeat.id ? { ...s, seatNumber: undefined } : s
      );
      await saveStudents(updatedStudents);
    }
  };
  
  // Get unassigned students for current classroom
  const unassignedStudents = studentsForCurrentClass.filter(s => !s.seatNumber);

  // Export Attendance - 靚 format
  const handleExport = async () => {
    const present = studentsForCurrentClass.filter(s => attendance.get(s.id));
    const absent = studentsForCurrentClass.filter(s => !attendance.get(s.id));
    
    const today = new Date();
    const dateStr = today.toLocaleDateString('zh-HK', { 
      year: 'numeric', 
      month: 'long', 
      day: 'numeric',
      weekday: 'long'
    });
    
    const report = `
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
        📋 點 名 記 錄 表
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

🏫 班別：${selectedClass?.name || '-'}
📅 日期：${dateStr}
⏰ 時間：${today.toLocaleTimeString('zh-HK', { hour: '2-digit', minute: '2-digit' })}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

📊 出席概況
   應到人數：${studentsForCurrentClass.length} 人
   實際到人：${present.length} 人
   未到人數：${absent.length} 人
   出席率：  ${getAttendanceRate()}%

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

✅ 已到同學（${present.length}人）
${present.length > 0 ? present.map(s => `   ${s.seatNumber ? `[${String(s.seatNumber).padStart(2, '0')}]` : '[  ]'} ${s.name}`).join('\n') : '   （無）'}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

❌ 未到同學（${absent.length}人）
${absent.length > 0 ? absent.map(s => `   ${s.seatNumber ? `[${String(s.seatNumber).padStart(2, '0')}]` : '[  ]'} ${s.name}`).join('\n') : '   （無）'}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
      點名老師：_______________
      備註：_________________
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    `.trim();
    
    try {
      await Share.share({ message: report });
    } catch (e) {
      Alert.alert('點名報告', report);
    }
  };
  
  // Get student at seat
  const getStudentAtSeat = (seatNum: number) => {
    if (!selectedClass) return null;
    return students.find(s => s.seatNumber === seatNum && s.classroomId === selectedClass.id);
  };

  // CSV Import
  const [showImport, setShowImport] = useState(false);
  const [importText, setImportText] = useState('');

  const handleImportCSV = async () => {
    if (!importText.trim()) {
      Alert.alert('錯誤', '請粘貼 CSV 內容');
      return;
    }

    try {
      const lines = importText.trim().split('\n');
      const header = lines[0].toLowerCase();

      // Auto-detect format
      let hasHeader = header.includes('classroom') || header.includes('class_code') || header.includes('name');
      let startIdx = hasHeader ? 1 : 0;

      const newClasses: ClassInfo[] = [];
      const newStudents: Student[] = [];
      const classMap = new Map<string, string>(); // classroom name -> id
      const seatCountMap = new Map<string, number>(); // classroom name -> seat counter

      for (let i = startIdx; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;

        // Try CSV format first
        let classroomName = '', classCode = '', name = '', seatNum = 0;
        let csvSeat = NaN; // Track if CSV has valid seat number

        if (line.includes(',')) {
          const parts = line.split(',').map(p => p.trim().replace(/^"|"$/g, ''));
          if (parts.length >= 3) {
            classroomName = parts[0];
            classCode = parts[1];
            name = parts[2];
            // Use CSV seat_number if valid, otherwise auto-assign per classroom
            csvSeat = parts[3] ? parseInt(parts[3]) : NaN;
            seatNum = isNaN(csvSeat) ? (seatCountMap.get(classroomName) || 0) + 1 : csvSeat;
          }
        } else {
          // Tab-separated or space-separated
          const parts = line.split(/[\t ]+/);
          if (parts.length >= 2) {
            classroomName = parts[0];
            classCode = parts[1];
            name = parts.length > 2 ? parts[2] : `Student${i}`;
            csvSeat = parts.length > 3 ? parseInt(parts[3]) : NaN;
            seatNum = isNaN(csvSeat) ? (seatCountMap.get(classroomName) || 0) + 1 : csvSeat;
          }
        }

        if (!name || !classroomName) continue;

        // Skip if this student already exists in current data (by classroom + name)
        const exists = students.some(s => s.classroomId === classMap.get(classroomName) && s.name === name);
        if (exists) continue;

        // Create or reuse classroom
        if (!classMap.has(classroomName)) {
          const newClass: ClassInfo = {
            id: `import_${Date.now()}_${classMap.size}`,
            name: classroomName,
            date: new Date().toISOString().split('T')[0],
          };
          newClasses.push(newClass);
          classMap.set(classroomName, newClass.id);
          seatCountMap.set(classroomName, 0); // Reset counter for new classroom
        }

        // Increment seat counter for this classroom (only for auto-assigned seats)
        if (isNaN(csvSeat)) {
          seatCountMap.set(classroomName, (seatCountMap.get(classroomName) || 0) + 1);
        } else {
          seatCountMap.set(classroomName, csvSeat);
        }

        const student: Student = {
          id: `import_${Date.now()}_${i}`,
          name,
          classCode,
          seatNumber: seatNum,
          classroomId: classMap.get(classroomName),
        };
        newStudents.push(student);
      }

      if (newStudents.length === 0) {
        Alert.alert('錯誤', '無法解析 CSV 格式，請確認格式正確');
        return;
      }

      // Merge with existing
      const updatedClasses = [...classes, ...newClasses];
      const updatedStudents = [...students, ...newStudents];

      await AsyncStorage.setItem(STORAGE_CLASSES, JSON.stringify(updatedClasses));
      await AsyncStorage.setItem(STORAGE_STUDENTS, JSON.stringify(updatedStudents));

      setClasses(updatedClasses);
      setStudents(updatedStudents);
      setShowImport(false);
      setImportText('');

      Alert.alert(
        '導入成功',
        `已導入 ${newStudents.length} 個學生到 ${newClasses.length} 個教室\n\n記得去「班別管理」切換到相應教室查看！`
      );
    } catch (e) {
      Alert.alert('錯誤', '導入失敗：' + String(e));
    }
  };
  
  // Holiday Mode Import - Simple name list
  const handleImportHolidayCSV = async () => {
    if (!importText.trim()) {
      Alert.alert('錯誤', '請粘貼名單內容');
      return;
    }

    try {
      const lines = importText.trim().split('\n');
      const newHolidayStudents: Student[] = [];

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;

        // Simple format: name or classcode,name
        let name = '', classCode = '';
        
        if (line.includes(',')) {
          const parts = line.split(',').map(p => p.trim().replace(/^"|"$/g, ''));
          classCode = parts[0];
          name = parts[1] || parts[0];
        } else {
          name = line;
        }

        if (!name) continue;

        const student: Student = {
          id: `holiday_${Date.now()}_${i}`,
          name,
          classCode: classCode || undefined,
        };
        newHolidayStudents.push(student);
      }

      if (newHolidayStudents.length === 0) {
        Alert.alert('錯誤', '無法解析名單格式');
        return;
      }

      // Merge with existing holiday students
      const updatedHolidayStudents = [...holidayStudents, ...newHolidayStudents];
      await saveHolidayStudents(updatedHolidayStudents);
      
      // Clear attendance for new students
      const newMap = new Map(holidayAttendance);
      newHolidayStudents.forEach(s => newMap.set(s.id, false));
      setHolidayAttendance(newMap);
      await saveHolidayAttendance(Array.from(newMap.entries()).map(([studentId, present]) => ({ studentId, present })));

      setShowImport(false);
      setImportText('');

      Alert.alert('導入成功', `已導入 ${newHolidayStudents.length} 人到假期名單`);
    } catch (e) {
      Alert.alert('錯誤', '導入失敗：' + String(e));
    }
  };
  
  // Delete all holiday students
  const handleClearHolidayStudents = () => {
    Alert.alert('確認清除', '清空假期名單所有學生？', [
      { text: '取消', style: 'cancel' },
      { text: '確認清除', style: 'destructive', onPress: async () => {
        await saveHolidayStudents([]);
        setHolidayAttendance(new Map());
        await saveHolidayAttendance([]);
        Alert.alert('已清除', '假期名單已清空');
      }},
    ]);
  };

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <View style={styles.container}>
      <StatusBar style="auto" />
      
      {/* Header */}
      <View style={styles.headerRow}>
        <Text style={styles.title}>📋 點名系統</Text>
        <TouchableOpacity 
          style={[styles.holidayModeBtn, holidayMode && styles.holidayModeBtnActive]}
          onPress={() => setHolidayMode(!holidayMode)}
        >
          <Text style={styles.holidayModeBtnText}>
            {holidayMode ? '🎉 假期mode' : '☀️ 普通'}
          </Text>
        </TouchableOpacity>
      </View>
      
      {/* Class Selector */}
      {!holidayMode && (
        <View style={styles.classSelector}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {classes.map(cls => (
              <TouchableOpacity
                key={cls.id}
                style={[styles.classTab, selectedClass?.id === cls.id && styles.classTabActive]}
                onPress={() => selectClass(cls)}
              >
                <Text style={[styles.classTabText, selectedClass?.id === cls.id && styles.classTabTextActive]}>
                  {cls.name}
                </Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity style={styles.addClassBtn} onPress={() => setShowClassManager(true)}>
              <Text style={styles.addClassBtnText}>⚙️ 班</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      )}
      
      {/* View Mode Toggle */}
      {!holidayMode && (
        <View style={styles.viewToggle}>
          <TouchableOpacity 
            style={[styles.toggleBtn, viewMode === 'list' && styles.toggleBtnActive]}
            onPress={() => setViewMode('list')}
          >
            <Text style={[styles.toggleBtnText, viewMode === 'list' && styles.toggleBtnTextActive]}>📝 名單</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.toggleBtn, viewMode === 'seating' && styles.toggleBtnActive]}
            onPress={() => setViewMode('seating')}
          >
            <Text style={[styles.toggleBtnText, viewMode === 'seating' && styles.toggleBtnTextActive]}>🪑 座位表</Text>
          </TouchableOpacity>
        </View>
      )}
      
      {/* Stats */}
      {!holidayMode && (
        <View style={styles.stats}>
          <View style={styles.statBox}>
            <Text style={styles.statNum}>{studentsForCurrentClass.length}</Text>
            <Text style={styles.statLabel}>總人</Text>
          </View>
          <View style={[styles.statBox, styles.presentBox]}>
            <Text style={[styles.statNum, styles.presentNum]}>
              {studentsForCurrentClass.filter(s => attendance.get(s.id)).length}
            </Text>
            <Text style={styles.statLabel}>已到</Text>
          </View>
          <View style={[styles.statBox, styles.absentBox]}>
            <Text style={[styles.statNum, styles.absentNum]}>
              {studentsForCurrentClass.filter(s => !attendance.get(s.id)).length}
            </Text>
            <Text style={styles.statLabel}>未到</Text>
          </View>
          <View style={[styles.statBox, styles.rateBox]}>
            <Text style={[styles.statNum, styles.rateNum]}>
              {studentsForCurrentClass.length > 0
                ? Math.round((studentsForCurrentClass.filter(s => attendance.get(s.id)).length / studentsForCurrentClass.length) * 100)
                : 0}%
            </Text>
            <Text style={styles.statLabel}>出席率</Text>
          </View>
        </View>
      )}
      
      {/* Action Buttons */}
      {holidayMode ? (
        /* Holiday Mode - Just Import */
        <View style={styles.actions}>
          <TouchableOpacity style={styles.addBtn} onPress={() => setShowImport(true)}>
            <Text style={styles.addBtnText}>📥 導入名單</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.addBtn} onPress={handleClearHolidayStudents}>
            <Text style={styles.addBtnText}>🗑️ 清空</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.addBtn} onPress={() => {
            // Holiday export
            const present = holidayStudents.filter(s => holidayAttendance.get(s.id));
            const absent = holidayStudents.filter(s => !holidayAttendance.get(s.id));
            const report = `
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
        📋 假期點名記錄
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

📅 日期：${new Date().toLocaleDateString('zh-HK', { year: 'numeric', month: 'long', day: 'numeric' })}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

📊 總人數：${holidayStudents.length} 人
   已到：  ${present.length} 人
   未到：  ${absent.length} 人

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

✅ 已到（${present.length}人）
${present.length > 0 ? present.map(s => `   ${s.classCode ? `[${s.classCode}]` : ''} ${s.name}`).join('\n') : '   （無）'}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

❌ 未到（${absent.length}人）
${absent.length > 0 ? absent.map(s => `   ${s.classCode ? `[${s.classCode}]` : ''} ${s.name}`).join('\n') : '   （無）'}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
            `.trim();
            Share.share({ message: report });
          }}>
            <Text style={styles.addBtnText}>📤 導出</Text>
          </TouchableOpacity>
        </View>
      ) : (
        /* Normal Mode */
        <View style={styles.actions}>
          <TouchableOpacity style={styles.addBtn} onPress={() => setShowAddStudent(true)}>
            <Text style={styles.addBtnText}>➕ 學生</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.importBtn} onPress={() => setShowImport(true)}>
            <Text style={styles.importBtnText}>📥 CSV</Text>
          </TouchableOpacity>
          {viewMode === 'seating' && (
            <TouchableOpacity
              style={[styles.editBtn, editMode && styles.editBtnActive]}
              onPress={() => setEditMode(!editMode)}
            >
              <Text style={styles.editBtnText}>{editMode ? '✅ 完成編排' : '✏️ 編排座位'}</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={styles.resetBtn} onPress={() => {
            const newMap = new Map<string, boolean>();
            studentsForCurrentClass.forEach(s => newMap.set(s.id, false));
            setAttendance(newMap);
            saveAttendance([]);
          }}>
            <Text style={styles.resetBtnText}>🔄 重置</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.exportBtn} onPress={handleExport}>
            <Text style={styles.exportBtnText}>📤 導出</Text>
          </TouchableOpacity>
        </View>
      )}
      
      {/* Student List */}
      {holidayMode ? (
        /* Holiday Mode - Simple List */
        <ScrollView style={styles.list}>
          {holidayStudents.length === 0 ? (
            <Text style={styles.empty}>未有學生資料，請撳上方「導入名單」</Text>
          ) : (
            holidayStudents.map(student => (
              <View key={student.id} style={styles.studentItem}>
                <View style={styles.studentInfo}>
                  <Text style={styles.studentName}>{student.name}</Text>
                  <Text style={styles.classCode}>{student.classCode || '-'}</Text>
                </View>
                <TouchableOpacity 
                  style={[styles.statusContainer, holidayAttendance.get(student.id) && styles.studentPresent]}
                  onPress={() => toggleHolidayAttendance(student.id)}
                >
                  <Text style={styles.status}>{holidayAttendance.get(student.id) ? '✅' : '⏳'}</Text>
                </TouchableOpacity>
              </View>
            ))
          )}
          <Text style={styles.hint}>👆 撳下切換已到/未到</Text>
        </ScrollView>
      ) : (
        /* Normal Mode */
        viewMode === 'list' ? (
          <ScrollView style={styles.list}>
            {!selectedClass ? (
              <Text style={styles.empty}>請先選擇教室</Text>
            ) : studentsForCurrentClass.length === 0 ? (
              <Text style={styles.empty}>未有學生，撳上方➕加入或使用 CSV 導入</Text>
            ) : (
              studentsForCurrentClass.map(student => (
                <SwipeableStudentItem key={student.id} student={student} />
              ))
            )}
            <Text style={styles.hint}>👆 左拉顯示編輯/刪除 | 撳下打勾/取消</Text>
          </ScrollView>
        ) : (
          /* Seating Chart View - 6x6 */
          <ScrollView style={styles.seatingContainer}>
            {editMode && unassignedStudents.length > 0 && (
              <View style={styles.unassignedBar}>
                <Text style={styles.unassignedTitle}>未編排：{unassignedStudents.length}人（長按再選擇目標座位）</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  {unassignedStudents.map(s => (
                    <TouchableOpacity
                      key={s.id}
                      style={styles.unassignedChip}
                      onLongPress={() => handleMoveStudent(s, null)}
                      delayLongPress={400}
                    >
                      <Text style={styles.unassignedChipText}>{s.name}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            )}

          <View style={styles.seatingGrid}>
            {Array.from({ length: Math.ceil(TOTAL_SEATS / SEATS_PER_ROW) }).map((_, rowIndex) => (
              <View key={rowIndex} style={styles.seatingRow}>
                {Array.from({ length: SEATS_PER_ROW }).map((_, colIndex) => {
                  const seatNum = rowIndex * SEATS_PER_ROW + colIndex + 1;
                  const student = getStudentAtSeat(seatNum);
                  const isPresent = student ? attendance.get(student.id) : false;

                  return (
                    <TouchableOpacity
                      key={seatNum}
                      style={[
                        styles.seat,
                        student && styles.seatOccupied,
                        student && isPresent && styles.seatPresent,
                        student && !isPresent && styles.seatAbsent,
                      ]}
                      onPress={() => {
                        if (editMode) {
                          handleSeatPress(seatNum);
                        } else if (student) {
                          toggleAttendance(student.id);
                        }
                      }}
                      onLongPress={() => {
                        if (editMode && student) {
                          handleMoveStudent(student, seatNum);
                        } else if (!editMode && student) {
                          handleDeleteStudent(student.id, student.name);
                        }
                      }}
                      delayLongPress={400}
                    >
                      <Text style={styles.seatNum}>{seatNum}</Text>
                      {student ? (
                        <>
                          <Text style={[styles.seatName, isPresent && styles.seatNamePresent]} numberOfLines={1}>
                            {student.name}
                          </Text>
                          <Text style={styles.seatStatus}>{isPresent ? '✅' : '❌'}</Text>
                        </>
                      ) : (
                        <Text style={styles.seatEmpty}>{editMode ? '➕' : '-'}</Text>
                      )}
                    </TouchableOpacity>
                  );
                })}
              </View>
            ))}
          </View>
          <Text style={styles.hint}>👆 座位表模式：撳人名點名 | ✏️ 編排模式：長按學生 → 選擇目標座位</Text>
        </ScrollView>
        )
      )}
      
      {/* Add/Edit Student Modal */}
      <Modal visible={showAddStudent} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>
              {editingStudent ? '✏️ 編輯學生' : '➕ 新增學生'}
            </Text>
            
            <TextInput
              style={styles.input}
              placeholder="學生姓名"
              value={editingStudent ? editStudentName : newStudentName}
              onChangeText={editingStudent ? setEditStudentName : setNewStudentName}
            />
            
            <TextInput
              style={styles.input}
              placeholder="座位號碼（可選）"
              value={editingStudent ? editStudentSeat : newStudentSeat}
              onChangeText={editingStudent ? setEditStudentSeat : setNewStudentSeat}
              keyboardType="numeric"
            />
            
            <View style={styles.modalBtns}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => {
                setShowAddStudent(false);
                setNewStudentName('');
                setNewStudentSeat('');
                setEditStudentName('');
                setEditStudentSeat('');
                setEditingStudent(null);
              }}>
                <Text style={styles.cancelBtnText}>取消</Text>
              </TouchableOpacity>
              <TouchableOpacity 
                style={styles.confirmBtn} 
                onPress={editingStudent ? handleSaveEditStudent : handleAddStudent}
              >
                <Text style={styles.confirmBtnText}>確認</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
      
      {/* Add Class Modal */}
      <Modal visible={showAddClass} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>
              {editingClass ? '✏️ 編輯班別' : '➕ 新增班別'}
            </Text>
            
            <TextInput
              style={styles.input}
              placeholder="班別名稱（如：3A）"
              value={editingClass ? editClassName : newClassName}
              onChangeText={editingClass ? setEditClassName : setNewClassName}
            />
            
            <View style={styles.modalBtns}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => {
                setShowAddClass(false);
                setNewClassName('');
                setEditClassName('');
                setEditingClass(null);
              }}>
                <Text style={styles.cancelBtnText}>取消</Text>
              </TouchableOpacity>
              <TouchableOpacity 
                style={styles.confirmBtn} 
                onPress={editingClass ? handleSaveClassEdit : handleAddClass}
              >
                <Text style={styles.confirmBtnText}>確認</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
      
      {/* Class Manager Modal */}
      <Modal visible={showClassManager} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>⚙️ 班別管理</Text>
            
            <ScrollView style={styles.classManagerList}>
              {classes.map(cls => (
                <View key={cls.id} style={styles.classItem}>
                  <View style={styles.classItemInfo}>
                    <Text style={styles.classItemName}>{cls.name}</Text>
                    <Text style={styles.classItemDate}>{cls.date}</Text>
                  </View>
                  <View style={styles.classItemActions}>
                    <TouchableOpacity 
                      style={styles.classEditBtn}
                      onPress={() => handleEditClass(cls)}
                    >
                      <Text style={styles.classEditBtnText}>✏️</Text>
                    </TouchableOpacity>
                    <TouchableOpacity 
                      style={styles.classDeleteBtn}
                      onPress={() => handleDeleteClass(cls)}
                    >
                      <Text style={styles.classDeleteBtnText}>🗑️</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
              
              {classes.length === 0 && (
                <Text style={styles.empty}>暫時沒有班別</Text>
              )}
            </ScrollView>
            
            <TouchableOpacity
              style={styles.addNewClassBtn}
              onPress={() => {
                setShowClassManager(false);
                setShowAddClass(true);
              }}
            >
              <Text style={styles.addNewClassBtnText}>➕ 新增班別</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.clearDataBtn}
              onPress={() => {
                Alert.alert(
                  '⚠️ 清除所有數據',
                  '呢個會刪除所有班別、學生同點名記錄，無法恢復！',
                  [
                    { text: '取消', style: 'cancel' },
                    {
                      text: '確認清除',
                      style: 'destructive',
                      onPress: async () => {
                        await AsyncStorage.clear();
                        setClasses([]);
                        setStudents([]);
                        setSelectedClass(null);
                        setAttendance(new Map());
                        setShowClassManager(false);
                        Alert.alert('已清除', '請重新整理 App');
                      },
                    },
                  ]
                );
              }}
            >
              <Text style={styles.clearDataBtnText}>🗑️ 清除所有數據</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.cancelBtn}
              onPress={() => setShowClassManager(false)}
            >
              <Text style={styles.cancelBtnText}>關閉</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
      
      {/* Student Picker Modal */}
      <Modal visible={showStudentPicker} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>分配座位 #{selectedSeat}</Text>
            
            <ScrollView style={styles.pickerList}>
              <TouchableOpacity 
                style={styles.pickerItem}
                onPress={() => {
                  removeStudentFromSeat(selectedSeat!);
                  setShowStudentPicker(false);
                }}
              >
                <Text style={styles.pickerItemText}>🗑️ 移除（留空）</Text>
              </TouchableOpacity>
              
              {unassignedStudents.map(s => (
                <TouchableOpacity 
                  key={s.id} 
                  style={styles.pickerItem}
                  onPress={() => assignStudentToSeat(s.id)}
                >
                  <Text style={styles.pickerItemText}>👤 {s.name}</Text>
                </TouchableOpacity>
              ))}
              
              {unassignedStudents.length === 0 && (
                <Text style={styles.pickerEmpty}>所有學生已分配座位</Text>
              )}
            </ScrollView>
            
            <TouchableOpacity
              style={styles.cancelBtn}
              onPress={() => setShowStudentPicker(false)}
            >
              <Text style={styles.cancelBtnText}>關閉</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* CSV Import Modal */}
      <Modal visible={showImport} transparent animationType="slide" onRequestClose={() => { Keyboard.dismiss(); setShowImport(false); }}>
        <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
          <View style={styles.modalOverlay}>
            <ScrollView
              contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}
              keyboardShouldPersistTaps="handled"
            >
              <View style={styles.modalContent}>
                <Text style={styles.modalTitle}>
                  {holidayMode ? '📥 導入假期名單' : '📥 CSV 導入'}
                </Text>
                <Text style={styles.importHint}>
                  {holidayMode 
                    ? '每行一個姓名，可加班別（如：1A,張三）\n👆 按空白處可關閉鍵盤'
                    : '粘貼 CSV 內容（需包含 classroom, class_code, name, seat_number 四欄）\n👆 按空白處可關閉鍵盤'
                  }
                </Text>
                <TextInput
                  style={[styles.input, { height: 200, textAlignVertical: 'top' }]}
                  placeholder={holidayMode ? "1A,張三\n2B,李四\n3C,王五" : "classroom,class_code,name,seat_number\n201,1C,王小明,1\n201,1A,李小華,2\n..."}
                  value={importText}
                  onChangeText={setImportText}
                  multiline
                  numberOfLines={8}
                  autoFocus
                />
                <TouchableOpacity
                  style={styles.confirmBtn}
                  onPress={() => { Keyboard.dismiss(); holidayMode ? handleImportHolidayCSV() : handleImportCSV(); }}
                >
                  <Text style={styles.confirmBtnText}>確認導入</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.cancelBtn}
                  onPress={() => { Keyboard.dismiss(); setShowImport(false); setImportText(''); }}
                >
                  <Text style={styles.cancelBtnText}>取消</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </TouchableWithoutFeedback>
      </Modal>

      {/* Seat Move Picker Modal - for move/swap in edit mode */}
      <Modal visible={showSeatMovePicker} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>
              🎯 移動 {movingStudent?.name}
              {movingFromSeat ? `（由座位 ${movingFromSeat}）` : '（從未編排）'}
            </Text>
            <Text style={styles.importHint}>選擇目標座位：</Text>
            <ScrollView style={styles.pickerList}>
              {Array.from({ length: Math.ceil(TOTAL_SEATS / SEATS_PER_ROW) }).map((_, rowIndex) => (
                <View key={rowIndex} style={styles.seatingRow}>
                  {Array.from({ length: SEATS_PER_ROW }).map((_, colIndex) => {
                    const seatNum = rowIndex * SEATS_PER_ROW + colIndex + 1;
                    const occupant = studentsForCurrentClass.find(s => s.seatNumber === seatNum);
                    const isCurrent = movingFromSeat === seatNum;

                    return (
                      <TouchableOpacity
                        key={seatNum}
                        style={[
                          styles.seat,
                          occupant ? styles.seatOccupied : null,
                          isCurrent ? styles.seatCurrent : null,
                        ]}
                        onPress={() => !isCurrent && confirmMoveToSeat(seatNum)}
                        disabled={isCurrent}
                      >
                        <Text style={styles.seatNum}>{seatNum}</Text>
                        <Text style={styles.movePickerName} numberOfLines={1}>
                          {isCurrent ? '←現在' : (occupant?.name || '-')}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ))}
            </ScrollView>
            <TouchableOpacity
              style={styles.cancelBtn}
              onPress={() => { setShowSeatMovePicker(false); setMovingStudent(null); setMovingFromSeat(null); }}
            >
              <Text style={styles.cancelBtnText}>取消</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f0f4f8',
    paddingTop: 50,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 15,
    color: '#333',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 15,
    marginBottom: 15,
  },
  holidayModeBtn: {
    backgroundColor: '#E0E0E0',
    paddingVertical: 8,
    paddingHorizontal: 15,
    borderRadius: 20,
  },
  holidayModeBtnActive: {
    backgroundColor: '#9C27B0',
  },
  holidayModeBtnText: {
    fontSize: 14,
    color: '#333',
  },
  classSelector: {
    paddingHorizontal: 15,
    marginBottom: 10,
  },
  classTab: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    backgroundColor: '#fff',
    borderRadius: 20,
    marginRight: 10,
  },
  classTabActive: {
    backgroundColor: '#2196F3',
  },
  classTabText: {
    fontSize: 16,
    color: '#666',
  },
  classTabTextActive: {
    color: '#fff',
    fontWeight: 'bold',
  },
  addClassBtn: {
    paddingHorizontal: 15,
    paddingVertical: 10,
    backgroundColor: '#E3F2FD',
    borderRadius: 20,
  },
  addClassBtnText: {
    fontSize: 16,
    color: '#2196F3',
  },
  viewToggle: {
    flexDirection: 'row',
    marginHorizontal: 15,
    marginBottom: 15,
    backgroundColor: '#fff',
    borderRadius: 10,
    padding: 5,
  },
  toggleBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 8,
  },
  toggleBtnActive: {
    backgroundColor: '#4CAF50',
  },
  toggleBtnText: {
    fontSize: 16,
    color: '#666',
  },
  toggleBtnTextActive: {
    color: '#fff',
    fontWeight: 'bold',
  },
  stats: {
    flexDirection: 'row',
    marginHorizontal: 15,
    marginBottom: 15,
    gap: 10,
  },
  statBox: {
    flex: 1,
    backgroundColor: '#fff',
    padding: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  presentBox: {
    backgroundColor: '#E8F5E9',
  },
  absentBox: {
    backgroundColor: '#FFEBEE',
  },
  rateBox: {
    backgroundColor: '#E3F2FD',
  },
  statNum: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#333',
  },
  presentNum: {
    color: '#4CAF50',
  },
  absentNum: {
    color: '#F44336',
  },
  rateNum: {
    color: '#2196F3',
  },
  statLabel: {
    fontSize: 11,
    color: '#666',
  },
  actions: {
    flexDirection: 'row',
    marginHorizontal: 15,
    marginBottom: 15,
    gap: 10,
    flexWrap: 'wrap',
  },
  addBtn: {
    backgroundColor: '#4CAF50',
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 10,
  },
  addBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  editBtn: {
    backgroundColor: '#FF9800',
    paddingVertical: 12,
    paddingHorizontal: 15,
    borderRadius: 10,
  },
  editBtnActive: {
    backgroundColor: '#4CAF50',
  },
  editBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  resetBtn: {
    backgroundColor: '#9E9E9E',
    paddingVertical: 12,
    paddingHorizontal: 15,
    borderRadius: 10,
  },
  resetBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  exportBtn: {
    backgroundColor: '#2196F3',
    paddingVertical: 12,
    paddingHorizontal: 15,
    borderRadius: 10,
  },
  exportBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  importBtn: {
    backgroundColor: '#9C27B0',
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 10,
  },
  importBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  exportBtn: {
    backgroundColor: '#2196F3',
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 10,
  },
  exportBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  clearDataBtn: {
    backgroundColor: '#F44336',
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 10,
  },
  clearDataBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  importHint: {
    fontSize: 13,
    color: '#666',
    marginBottom: 10,
    lineHeight: 18,
  },
  list: {
    flex: 1,
    marginHorizontal: 15,
    backgroundColor: '#fff',
    borderRadius: 15,
    padding: 15,
  },
  empty: {
    textAlign: 'center',
    color: '#999',
    marginTop: 30,
    fontSize: 16,
  },
  studentItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 15,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
    borderRadius: 10,
    marginBottom: 5,
  },
  studentPresent: {
    backgroundColor: '#E8F5E9',
  },
  // Swipeable student item styles - iOS style
  swipeableContainer: {
    marginBottom: 8,
  },
  swipeRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  swipeActionBtn: {
    width: 75,
    height: '100%',
    backgroundColor: '#007AFF',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 10,
  },
  swipeActionDelete: {
    backgroundColor: '#FF3B30',
  },
  swipeActionEmoji: {
    fontSize: 20,
    marginBottom: 2,
  },
  swipeActionText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
  },
  swipeActionTextDelete: {
    color: '#fff',
  },
  swipeableCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 1,
  },
  studentItemContent: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 15,
  },
  studentInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  seatBadgeContainer: {
    width: 32,
    height: 32,
    backgroundColor: '#E3F2FD',
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  seatBadge: {
    width: 28,
    height: 28,
    textAlign: 'center',
    lineHeight: 28,
    fontSize: 14,
    color: '#2196F3',
    fontWeight: 'bold',
  },
  statusContainer: {
    paddingHorizontal: 8,
  },
  studentName: {
    fontSize: 17,
    color: '#333',
  },
  classCode: {
    fontSize: 12,
    color: '#999',
    marginTop: 2,
  },
  studentNamePresent: {
    color: '#4CAF50',
    fontWeight: 'bold',
  },
  status: {
    fontSize: 14,
    color: '#999',
  },
  statusPresent: {
    color: '#4CAF50',
    fontWeight: 'bold',
  },
  hint: {
    textAlign: 'center',
    color: '#999',
    fontSize: 12,
    marginTop: 15,
    marginBottom: 20,
  },
  seatingContainer: {
    flex: 1,
    marginHorizontal: 15,
    backgroundColor: '#fff',
    borderRadius: 15,
    padding: 15,
  },
  unassignedBar: {
    backgroundColor: '#FFF3E0',
    borderRadius: 10,
    padding: 10,
    marginBottom: 15,
  },
  unassignedTitle: {
    fontSize: 14,
    color: '#E65100',
    marginBottom: 8,
    fontWeight: 'bold',
  },
  unassignedChip: {
    backgroundColor: '#FF9800',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 15,
    marginRight: 8,
  },
  unassignedChipText: {
    color: '#fff',
    fontSize: 14,
  },
  seatingGrid: {
    gap: 6,
  },
  seatingRow: {
    flexDirection: 'row',
    gap: 6,
  },
  seat: {
    flex: 1,
    aspectRatio: 0.85,
    backgroundColor: '#f5f5f5',
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 3,
    borderWidth: 2,
    borderColor: '#e0e0e0',
  },
  seatOccupied: {
    backgroundColor: '#FFEBEE',
    borderColor: '#FFCDD2',
  },
  seatPresent: {
    backgroundColor: '#C8E6C9',
    borderColor: '#81C784',
  },
  seatAbsent: {
    backgroundColor: '#FFCDD2',
    borderColor: '#EF9A9A',
  },
  seatCurrent: {
    backgroundColor: '#FFF9C4',
    borderColor: '#F9A825',
    borderWidth: 2,
    borderStyle: 'dashed',
  },
  seatNum: {
    position: 'absolute',
    top: 2,
    left: 4,
    fontSize: 9,
    color: '#999',
  },
  seatName: {
    fontSize: 11,
    color: '#333',
    textAlign: 'center',
    fontWeight: '500',
  },
  seatNamePresent: {
    color: '#2E7D32',
    fontWeight: 'bold',
  },
  seatStatus: {
    fontSize: 10,
    marginTop: 1,
  },
  seatEmpty: {
    fontSize: 16,
    color: '#ccc',
  },
  movePickerName: {
    fontSize: 10,
    color: '#333',
    textAlign: 'center',
    marginTop: 1,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 25,
    width: '85%',
    maxHeight: '70%',
  },
  modalTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 20,
  },
  input: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 10,
    padding: 15,
    fontSize: 16,
    marginBottom: 15,
  },
  modalBtns: {
    flexDirection: 'row',
    gap: 15,
  },
  cancelBtn: {
    flex: 1,
    backgroundColor: '#9E9E9E',
    paddingVertical: 15,
    borderRadius: 10,
    alignItems: 'center',
  },
  cancelBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  confirmBtn: {
    flex: 1,
    backgroundColor: '#4CAF50',
    paddingVertical: 15,
    borderRadius: 10,
    alignItems: 'center',
  },
  confirmBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  pickerList: {
    maxHeight: 300,
    marginBottom: 15,
  },
  pickerItem: {
    padding: 15,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
    backgroundColor: '#f9f9f9',
    borderRadius: 8,
    marginBottom: 5,
  },
  pickerItemText: {
    fontSize: 16,
    color: '#333',
  },
  pickerEmpty: {
    textAlign: 'center',
    color: '#999',
    padding: 20,
  },
  // Class Manager styles
  classManagerList: {
    maxHeight: 300,
    marginBottom: 15,
  },
  classItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 15,
    backgroundColor: '#f9f9f9',
    borderRadius: 10,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#eee',
  },
  classItemInfo: {
    flex: 1,
  },
  classItemName: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
  },
  classItemDate: {
    fontSize: 12,
    color: '#999',
    marginTop: 2,
  },
  classItemActions: {
    flexDirection: 'row',
    gap: 10,
  },
  classEditBtn: {
    padding: 10,
    backgroundColor: '#E3F2FD',
    borderRadius: 8,
  },
  classEditBtnText: {
    fontSize: 16,
  },
  classDeleteBtn: {
    padding: 10,
    backgroundColor: '#FFEBEE',
    borderRadius: 8,
  },
  classDeleteBtnText: {
    fontSize: 16,
  },
  addNewClassBtn: {
    backgroundColor: '#4CAF50',
    paddingVertical: 15,
    borderRadius: 10,
    alignItems: 'center',
    marginBottom: 10,
  },
  addNewClassBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  clearDataBtn: {
    backgroundColor: '#f44336',
    paddingVertical: 15,
    borderRadius: 10,
    alignItems: 'center',
    marginBottom: 10,
  },
  clearDataBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
});
