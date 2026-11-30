/**
 * data.js — 课程数据库表结构、双数据集（Group 1 / Group 2）与外键关系元数据。
 * 供浏览器主线程（course.js / sql-kit.js）、Web Worker（query-worker.js）及 Node 测试共享。
 */
"use strict";

const tables = {
  classes: {
    label: "班级", schema: "id INTEGER PRIMARY KEY, title TEXT NOT NULL",
    columns: ["id", "title"], labels: ["班级编号", "班名"],
    rows: [[1, "一班"], [2, "二班"], [3, "三班"], [4, "四班"]]
  },
  students: {
    label: "学生", schema: "id INTEGER PRIMARY KEY, name TEXT NOT NULL, city TEXT NOT NULL, score INTEGER, class_id INTEGER NOT NULL REFERENCES classes(id)",
    columns: ["id", "name", "city", "score", "class_id"], labels: ["学号", "姓名", "城市", "成绩", "班级编号"],
    rows: [
      [1, "方宁", "杭州", 85, 1], [2, "李可", "苏州", 92, 2],
      [3, "陈悦", "杭州", 78, 1], [4, "王林", "南京", null, 3],
      [5, "周航", "苏州", 85, 2], [6, "许安", "南京", 96, 1],
      [7, "叶明", "杭州", 90, 3], [8, "吴晴", "宁波", 72, 2]
    ]
  },
  courses: {
    label: "课程", schema: "id INTEGER PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL, credits INTEGER NOT NULL",
    columns: ["id", "name", "category", "credits"], labels: ["课程编号", "课程名", "学科方向", "学分"],
    rows: [
      [101, "SQL 基础", "数据", 3], [102, "数据分析", "数据", 4],
      [103, "Python 编程", "开发", 4], [104, "算法入门", "开发", 3],
      [105, "产品设计", "设计", 2]
    ]
  },
  enrollments: {
    label: "选课成绩", schema: "id INTEGER PRIMARY KEY, student_id INTEGER NOT NULL REFERENCES students(id), course_id INTEGER NOT NULL REFERENCES courses(id), exam_date TEXT NOT NULL, grade INTEGER",
    columns: ["id", "student_id", "course_id", "exam_date", "grade"], labels: ["记录编号", "学号", "课程编号", "考试日期", "单科成绩"],
    rows: [
      [1, 1, 101, "2026-03-10", 82], [2, 1, 102, "2026-04-12", 90], [3, 1, 103, "2026-05-08", 88],
      [4, 2, 101, "2026-03-10", 95], [5, 2, 103, "2026-04-15", 91],
      [6, 3, 101, "2026-03-10", 76], [7, 3, 104, "2026-05-08", 84],
      [8, 4, 102, "2026-04-12", null],
      [9, 5, 101, "2026-03-10", 85], [10, 5, 102, "2026-04-12", 89],
      [11, 6, 103, "2026-04-15", 98], [12, 6, 104, "2026-05-08", 94],
      [13, 7, 101, "2026-03-10", 88]
    ]
  },
  teachers: {
    label: "教师", schema: "id INTEGER PRIMARY KEY, name TEXT NOT NULL, department TEXT NOT NULL, manager_id INTEGER REFERENCES teachers(id), hired_on TEXT NOT NULL",
    columns: ["id", "name", "department", "manager_id", "hired_on"], labels: ["工号", "姓名", "教研组", "上级工号", "入职日期"],
    rows: [
      [1, "林远", "教务处", null, "2021-09-01"],
      [2, "宋岚", "数据组", 1, "2022-03-15"],
      [3, "顾铭", "开发组", 1, "2022-08-20"],
      [4, "谢菲", "数据组", 2, "2024-02-10"],
      [5, "韩博", "开发组", 3, "2024-09-05"],
      [6, "陆晨", "数据组", 2, "2025-01-12"]
    ]
  }
};

// A second roster checks that a query also works when the practice data changes.
const alternateRows = {
  classes: [[1, "一班"], [2, "二班"], [3, "三班"]],
  students: [
    [11, "罗欣", "杭州", 80, 2], [12, "孙越", "合肥", null, 2],
    [13, "高云", "苏州", 96, 1], [14, "赵嘉", "杭州", 79, 1],
    [15, "张明", "苏州", 80, 2], [16, "杨乐", "上海", 96, 2]
  ],
  courses: [
    [101, "SQL 实战", "数据", 3], [102, "统计建模", "数据", 4],
    [103, "后端开发", "开发", 4], [104, "交互设计", "设计", 2]
  ],
  enrollments: [
    [21, 11, 101, "2026-03-15", 78], [22, 11, 102, "2026-04-20", 86],
    [23, 12, 101, "2026-03-15", null],
    [24, 13, 101, "2026-03-15", 94], [25, 13, 103, "2026-04-22", 98], [26, 13, 102, "2026-05-10", 92],
    [27, 15, 103, "2026-04-22", 80],
    [28, 16, 101, "2026-03-15", 92], [29, 16, 102, "2026-05-10", 96]
  ],
  teachers: [
    [1, "秦川", "教务处", null, "2020-07-01"],
    [2, "沈清", "数据组", 1, "2022-05-10"],
    [3, "唐舟", "开发组", 1, "2023-02-18"],
    [4, "白露", "数据组", 2, "2024-06-01"],
    [5, "程峰", "开发组", 3, "2025-03-01"]
  ]
};

const tableRelations = [
  { from: "students", fromCol: "class_id", to: "classes", toCol: "id" },
  { from: "enrollments", fromCol: "student_id", to: "students", toCol: "id" },
  { from: "enrollments", fromCol: "course_id", to: "courses", toCol: "id" },
  { from: "teachers", fromCol: "manager_id", to: "teachers", toCol: "id" }
];
