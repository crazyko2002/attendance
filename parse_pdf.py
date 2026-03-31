import fitz
import csv

doc = fitz.open(r'C:\Users\crazy\Downloads\Classroom Seating Chart in Colorful Lined Style (5).pdf')

# Room numbers by page (0-indexed)
ROOM_MAP = {0: '201', 1: '202', 2: '203', 3: '204'}

classrooms = {}

for page_num, page in enumerate(doc):
    room_num = ROOM_MAP.get(page_num, f'Room{page_num+1}')
    lines = page.get_text('text').split('\n')
    lines = [l.strip() for l in lines if l.strip()]
    
    classrooms[room_num] = []
    i = 0
    
    while i < len(lines):
        token = lines[i]
        i += 1
        
        if token.lower() == 'teacher!':
            continue
        
        if len(token) == 2 and token[0].isdigit() and token[1].isalpha():
            class_code = token
            if i < len(lines):
                name = lines[i]
                i += 1
                if name.lower() != 'teacher!':
                    classrooms[room_num].append({
                        'classroom': room_num,
                        'class_code': class_code,
                        'name': name
                    })
    
    print(f"Room {room_num}: {len(classrooms[room_num])} students")

# Write CSV
output_path = r'C:\Users\crazy\.openclaw\workspace\projects\simple-attendance\seating_data.csv'
with open(output_path, 'w', newline='', encoding='utf-8-sig') as f:
    writer = csv.DictWriter(f, fieldnames=['classroom', 'class_code', 'name', 'seat_number'])
    writer.writeheader()
    
    for room, students in sorted(classrooms.items()):
        for seat_num, s in enumerate(students, 1):
            writer.writerow({
                'classroom': s['classroom'],
                'class_code': s['class_code'],
                'name': s['name'],
                'seat_number': seat_num
            })

print(f"\nTotal: {sum(len(v) for v in classrooms.values())} students")
print(f"CSV saved to: {output_path}")
