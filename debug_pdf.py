import fitz

doc = fitz.open(r'C:\Users\crazy\Downloads\Classroom Seating Chart in Colorful Lined Style (5).pdf')

print(f"Total pages: {len(doc)}")

for page_num, page in enumerate(doc):
    blocks = page.get_text('blocks')
    print(f"\n=== Page {page_num+1} ({len(blocks)} blocks) ===")
    for i, block in enumerate(blocks[:30]):
        text = block[4].strip()
        if text:
            print(f"  [{i}] ({block[0]:.0f},{block[1]:.0f}) -> '{text}'")
