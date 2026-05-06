# GitHub Actions Workflows

This document describes the CI/CD pipelines configured for the AI Model Comparator project.

## Overview

The project uses two main workflows:
1. **CI (Continuous Integration)** - Automated testing and building on pull requests
2. **CD (Continuous Deployment)** - Automated deployment to production/staging

## CI Workflow (`ci.yml`)

### Triggers
- Pull requests to `main` or `dev` branches
- Pushes to `dev` branch

### Jobs

#### 1. Test & Build
- **Environment**: Ubuntu Latest with Node.js 22.x
- **Database**: MySQL 8.0 (service container)
- **Steps**:
  1. Checkout code
  2. Setup Node.js and pnpm
  3. Install dependencies
  4. Setup test environment variables
  5. Run database migrations
  6. Execute test suite
  7. Build application
  8. Upload build artifacts (retained for 7 days)

#### 2. Lint & Type Check
- **Purpose**: Code quality validation
- **Steps**:
  1. Run ESLint
  2. Run TypeScript type checking
- **Note**: Warnings don't fail the build

#### 3. Security Audit
- **Purpose**: Dependency vulnerability scanning
- **Steps**:
  1. Run `pnpm audit`
  2. Generate audit report
  3. Upload results (retained for 30 days)

### Required Secrets
None - uses test database and mock credentials

---

## CD Workflow (`cd.yml`)

### Triggers
- Push to `main` branch (automatic deployment)
- Manual trigger via `workflow_dispatch` (choose environment)

### Jobs

#### 1. Deploy
- **Environments**: Production or Staging
- **Steps**:
  1. Checkout code
  2. Install dependencies
  3. Build application
  4. Deploy to server via SSH:
     - Create backup
     - Pull latest changes
     - Install dependencies
     - Run migrations
     - Build application
     - Restart PM2 process
     - Verify deployment
  5. Rollback on failure (automatic)

#### 2. Health Check
- **Purpose**: Verify deployment success
- **Steps**:
  1. Wait for application to start
  2. Check HTTP response (200 OK)
  3. Test API endpoints
  4. Notify team of results

### Required Secrets

Configure these in GitHub repository settings (`Settings > Secrets and variables > Actions`):

| Secret Name | Description | Example |
|-------------|-------------|---------|
| `DEPLOY_HOST` | Server hostname or IP | `123.456.789.0` |
| `DEPLOY_USER` | SSH username | `aiapp` |
| `DEPLOY_SSH_KEY` | Private SSH key | `-----BEGIN RSA PRIVATE KEY-----...` |
| `DEPLOY_PORT` | SSH port (optional) | `22` |
| `DEPLOY_PATH` | Application path on server | `/home/aiapp/ai-model-comparator` |
| `APP_URL` | Application URL for health checks | `https://yourdomain.com` |

---

## Setup Instructions

### 1. Configure GitHub Secrets

```bash
# Generate SSH key pair (if not exists)
ssh-keygen -t rsa -b 4096 -C "github-actions@yourdomain.com" -f ~/.ssh/github_deploy

# Copy public key to server
ssh-copy-id -i ~/.ssh/github_deploy.pub aiapp@your-server.com

# Add private key to GitHub secrets
cat ~/.ssh/github_deploy
# Copy the output and add as DEPLOY_SSH_KEY secret
```

### 2. Add Secrets to GitHub

1. Go to repository: `https://github.com/your-github-username/AICompare`
2. Navigate to: `Settings > Secrets and variables > Actions`
3. Click `New repository secret`
4. Add each secret from the table above

### 3. Configure Environments (Optional)

For environment-specific deployments:

1. Go to `Settings > Environments`
2. Create `production` and `staging` environments
3. Add environment-specific secrets
4. Configure protection rules:
   - Require reviewers for production
   - Add deployment branches (main only for production)

### 4. Test Workflows

#### Test CI Workflow
```bash
# Create a feature branch
git checkout -b test/ci-workflow

# Make a change
echo "# Test" >> README.md

# Commit and push
git add .
git commit -m "test: CI workflow"
git push origin test/ci-workflow

# Create pull request on GitHub
# CI workflow will run automatically
```

#### Test CD Workflow
```bash
# Merge to main (after PR approval)
git checkout main
git merge test/ci-workflow
git push origin main

# CD workflow will run automatically
```

#### Manual Deployment
1. Go to `Actions` tab on GitHub
2. Select `CD - Continuous Deployment`
3. Click `Run workflow`
4. Choose environment (production/staging)
5. Click `Run workflow` button

---

## Workflow Status Badges

Add these badges to your README.md:

```markdown
![CI Status](https://github.com/your-github-username/AICompare/actions/workflows/ci.yml/badge.svg)
![CD Status](https://github.com/your-github-username/AICompare/actions/workflows/cd.yml/badge.svg)
```

---

## Troubleshooting

### CI Workflow Issues

**Problem**: Tests failing
```bash
# Run tests locally
pnpm test

# Check database connection
mysql -u root -p -e "SELECT 1;"
```

**Problem**: Build failing
```bash
# Run build locally
pnpm build

# Check for TypeScript errors
pnpm type-check
```

### CD Workflow Issues

**Problem**: SSH connection failed
```bash
# Test SSH connection
ssh -i ~/.ssh/github_deploy aiapp@your-server.com

# Check SSH key permissions
chmod 600 ~/.ssh/github_deploy
```

**Problem**: Deployment script failed
```bash
# SSH to server and check logs
ssh aiapp@your-server.com
cd /home/aiapp/ai-model-comparator
pm2 logs ai-model-comparator
```

**Problem**: Health check failed
```bash
# Check application status
pm2 status ai-model-comparator

# Check Nginx logs
sudo tail -f /var/log/nginx/ai-comparator-error.log

# Test locally
curl http://localhost:3000
```

### Rollback Deployment

If automatic rollback fails:

```bash
# SSH to server
ssh aiapp@your-server.com

# Find backups
ls -la /home/aiapp/ai-model-comparator-backup-*

# Manual rollback
cd /home/aiapp
rm -rf ai-model-comparator
cp -r ai-model-comparator-backup-YYYYMMDD_HHMMSS ai-model-comparator
cd ai-model-comparator
pm2 restart ai-model-comparator
```

---

## Best Practices

### Branch Strategy
- `main` - Production-ready code (protected)
- `dev` - Development integration branch
- `feature/*` - Feature branches (create PR to dev)
- `hotfix/*` - Urgent fixes (create PR to main)

### Pull Request Process
1. Create feature branch from `dev`
2. Make changes and commit
3. Push branch and create PR to `dev`
4. Wait for CI checks to pass
5. Request code review
6. Merge to `dev` after approval
7. Create PR from `dev` to `main` for production release

### Deployment Process
1. Merge approved PR to `main`
2. CD workflow triggers automatically
3. Monitor deployment in Actions tab
4. Verify health checks pass
5. Test application functionality
6. Monitor logs for errors

### Security
- Never commit secrets to repository
- Rotate SSH keys regularly
- Use environment-specific secrets
- Enable branch protection rules
- Require PR reviews for main branch
- Enable 2FA for GitHub account

---

## Monitoring & Notifications

### Slack Integration (Optional)

Add Slack notifications to workflows:

```yaml
- name: Notify Slack
  uses: 8398a7/action-slack@v3
  with:
    status: ${{ job.status }}
    text: 'Deployment to production completed'
    webhook_url: ${{ secrets.SLACK_WEBHOOK }}
  if: always()
```

### Email Notifications

GitHub sends email notifications for:
- Workflow failures
- Deployment status
- Security alerts

Configure in: `Settings > Notifications`

---

## Maintenance

### Weekly Tasks
- Review workflow run history
- Check for failed deployments
- Update dependencies if needed
- Review security audit reports

### Monthly Tasks
- Rotate SSH keys
- Review and update secrets
- Optimize workflow performance
- Update GitHub Actions versions

---

## Additional Resources

- [GitHub Actions Documentation](https://docs.github.com/en/actions)
- [Workflow Syntax](https://docs.github.com/en/actions/reference/workflow-syntax-for-github-actions)
- [Encrypted Secrets](https://docs.github.com/en/actions/security-guides/encrypted-secrets)
- [Environment Protection Rules](https://docs.github.com/en/actions/deployment/targeting-different-environments/using-environments-for-deployment)

---

**Last Updated**: February 2026
