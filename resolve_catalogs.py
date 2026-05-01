import json
import os

# Root package.json path
root_path = r'd:\c user kng\Downloads\Assignment_question\test-evals\package.json'

with open(root_path, 'r') as f:
    root_pkg = json.load(f)

catalog = root_pkg.get('workspaces', {}).get('catalog', {})

if not catalog:
    print("No catalog found in root package.json")
    exit(1)

# Find all package.json files
for root, dirs, files in os.walk(r'd:\c user kng\Downloads\Assignment_question\test-evals'):
    if 'node_modules' in root:
        continue
    for file in files:
        if file == 'package.json':
            pkg_path = os.path.join(root, file)
            with open(pkg_path, 'r') as f:
                content = f.read()
            
            modified = False
            for key, value in catalog.items():
                target = f'"{key}": "catalog:"'
                replacement = f'"{key}": "{value}"'
                if target in content:
                    content = content.replace(target, replacement)
                    modified = True
            
            if modified:
                with open(pkg_path, 'w') as f:
                    f.write(content)
                print(f"Modified {pkg_path}")
