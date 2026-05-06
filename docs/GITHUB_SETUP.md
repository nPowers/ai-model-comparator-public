# GitHub Repository Setup Guide

This guide will help you push the AI Model Comparator code to your GitHub repository.

## Prerequisites

- Git installed on your computer
- GitHub account
- GitHub CLI (`gh`) installed (optional but recommended)

## Option 1: Using GitHub CLI (Recommended)

### Step 1: Install GitHub CLI

**Windows:**
Download from: https://cli.github.com/

Or use winget:
```powershell
winget install --id GitHub.cli
```

**Mac:**
```bash
brew install gh
```

**Linux:**
```bash
sudo apt install gh
```

### Step 2: Authenticate with GitHub

```bash
gh auth login
```

Follow the prompts:
1. Choose "GitHub.com"
2. Choose "HTTPS"
3. Choose "Login with a web browser"
4. Copy the one-time code and press Enter
5. Browser will open - paste the code and authorize

### Step 3: Create Repository and Push

```bash
cd /path/to/ai-model-comparator

# Create GitHub repository
gh repo create ai-model-comparator --public --source=. --description="Multi-AI model comparison platform with real-time querying, quality scoring, and consensus analysis" --push
```

Done! Your code is now on GitHub.

## Option 2: Using GitHub Web Interface

### Step 1: Create Repository on GitHub

1. Go to https://github.com/new
2. Repository name: `ai-model-comparator`
3. Description: "Multi-AI model comparison platform with real-time querying, quality scoring, and consensus analysis"
4. Choose "Public" or "Private"
5. **Do NOT** initialize with README, .gitignore, or license
6. Click "Create repository"

### Step 2: Push Code from Command Line

GitHub will show you commands. Use these:

```bash
cd /path/to/ai-model-comparator

# Add remote (replace YOUR_USERNAME with your GitHub username)
git remote add origin https://github.com/YOUR_USERNAME/ai-model-comparator.git

# Push to GitHub
git branch -M main
git push -u origin main
```

### Step 3: Verify

Visit `https://github.com/YOUR_USERNAME/ai-model-comparator` to see your code!

## Option 3: Using Personal Access Token

If you prefer using a token instead of browser authentication:

### Step 1: Generate Token

1. Go to GitHub Settings → Developer settings → Personal access tokens → Tokens (classic)
2. Click "Generate new token (classic)"
3. Name: "AI Model Comparator"
4. Expiration: Choose duration
5. Scopes: Check `repo` (all sub-options)
6. Click "Generate token"
7. **Copy the token immediately** (you won't see it again)

### Step 2: Set Token as Environment Variable

**Windows PowerShell:**
```powershell
$env:GH_TOKEN="your_token_here"
```

**Mac/Linux:**
```bash
export GH_TOKEN="your_token_here"
```

### Step 3: Create Repository

```bash
cd /path/to/ai-model-comparator
gh repo create ai-model-comparator --public --source=. --description="Multi-AI model comparison platform" --push
```

## Current Repository Status

The local git repository is already initialized with all files committed:

```
Commit: Initial commit: AI Model Comparator platform with all features
Branch: main
Files: 17 new files including:
  - Complete frontend (React + TypeScript)
  - Complete backend (tRPC + Express)
  - Database schema and migrations
  - Windows installation scripts
  - Comprehensive documentation
```

## What's Included

Your repository will contain:

### Core Application
- ✅ Full-stack TypeScript application
- ✅ React 19 frontend with Tailwind CSS
- ✅ Express + tRPC backend
- ✅ MySQL/TiDB database schema
- ✅ Authentication and authorization
- ✅ Role-based access control

### Features
- ✅ Multi-AI model querying (OpenAI, Anthropic, Google, xAI)
- ✅ Real-time streaming support
- ✅ Quality scoring and consensus detection
- ✅ Slash commands (/rank, /estimate)
- ✅ Diff view comparison
- ✅ Query templates library (23 templates)
- ✅ Cost tracking dashboard
- ✅ Admin dashboard
- ✅ User management
- ✅ API key management
- ✅ Rate limiting by role
- ✅ Export functionality (JSON, CSV, Markdown)

### Documentation
- ✅ README.md - Project overview
- ✅ API.md - API documentation
- ✅ WINDOWS_INSTALL.md - Windows setup guide
- ✅ TESTING_GUIDE.md - Testing instructions
- ✅ GITHUB_SETUP.md - This file

### Scripts
- ✅ install-windows.ps1 - Automated Windows installation
- ✅ seed-data.mjs - Database seeding
- ✅ All npm scripts (dev, build, test, db:push)

## Repository Settings (Recommended)

After pushing, configure your repository:

### 1. Add Topics

Go to repository → About → Settings → Add topics:
- `ai`
- `comparison`
- `openai`
- `anthropic`
- `typescript`
- `react`
- `trpc`
- `model-comparison`

### 2. Set Up Branch Protection

Settings → Branches → Add rule:
- Branch name pattern: `main`
- ☑ Require pull request reviews before merging
- ☑ Require status checks to pass before merging

### 3. Add Secrets (if using GitHub Actions)

Settings → Secrets and variables → Actions → New repository secret

Add any API keys or secrets needed for CI/CD.

### 4. Enable Issues and Discussions

Settings → Features:
- ☑ Issues
- ☑ Discussions (optional)

## Updating the Repository

When you make changes:

```bash
# Stage changes
git add .

# Commit changes
git commit -m "Description of changes"

# Push to GitHub
git push origin main
```

## Cloning on Another Machine

To work on the project from another computer:

```bash
# Clone repository
git clone https://github.com/YOUR_USERNAME/ai-model-comparator.git
cd ai-model-comparator

# Install dependencies
pnpm install

# Set up environment
cp .env.example .env
# Edit .env with your API keys

# Set up database
pnpm db:push
node scripts/seed-data.mjs

# Start development
pnpm dev
```

## Troubleshooting

### Issue: "remote: Repository not found"

**Solution:** Check repository name and your GitHub username are correct.

### Issue: "Authentication failed"

**Solution:** 
- Re-run `gh auth login`
- Or regenerate your personal access token
- Ensure token has `repo` permissions

### Issue: "Updates were rejected"

**Solution:**
```bash
git pull origin main --rebase
git push origin main
```

### Issue: Large files warning

**Solution:** Add to `.gitignore`:
```
node_modules/
dist/
.env
*.log
.DS_Store
```

## Next Steps

After pushing to GitHub:

1. ✅ Add a nice README with screenshots
2. ✅ Set up GitHub Actions for CI/CD (optional)
3. ✅ Add a LICENSE file
4. ✅ Create a CONTRIBUTING.md guide
5. ✅ Add issue templates
6. ✅ Set up GitHub Pages for documentation (optional)

## Getting Help

- **GitHub CLI Docs**: https://cli.github.com/manual/
- **Git Documentation**: https://git-scm.com/doc
- **GitHub Guides**: https://guides.github.com/

---

**Ready to push!** Follow any of the options above when you get home. 🚀
