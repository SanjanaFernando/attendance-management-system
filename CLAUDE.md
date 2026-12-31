
# LessTaxi HR & Attendance Management System

## Project Objective
Build a secure, maintainable HR and Attendance Management
System based on the LessTaxi technical assignment.

## Architecture
- Frontend: Next.js, TypeScript, App Router
- Backend: Node.js, Express.js, TypeScript
- Database: MongoDB Atlas, Mongoose
- Authentication: JWT and bcrypt
- Validation: Zod
- API: REST, versioned under /api/v1

## Engineering Principles
- Follow clean, modular architecture.
- Separate controllers, services, repositories/models,
  middleware and validation schemas.
- Keep business logic out of route handlers.
- Use TypeScript strict mode.
- Avoid unnecessary abstractions.
- Follow consistent naming conventions.
- Implement centralized error handling.
- Never trust frontend authorization checks.

## Security Requirements
- Hash all passwords using bcrypt.
- Never expose password hashes.
- Enforce role-based authorization on backend routes.
- Employees can only access their own attendance.
- Admins can manage employee records and reports.
- Validate all incoming API requests.
- Use server-generated attendance timestamps.
- Store secrets only in environment variables.
- Protect authentication endpoints against abuse.

## Database Requirements
- Maintain clear Mongoose schemas.
- Add unique indexes for email and employee code.
- Support multiple attendance sessions per day.
- Enforce one active attendance session per employee.
- Preserve attendance history after deactivation.

## Testing Requirements
- Write unit and integration tests.
- Test successful and unsuccessful operations.
- Test role permissions and ownership restrictions.
- Test attendance edge cases and concurrent check-ins.

## Development Rules
- Never implement the entire application in one step.
- Read existing code before changing it.
- Explain architectural decisions before major changes.
- Do not introduce dependencies without justification.
- Do not silently change established API contracts.
- Run relevant tests after each implementation task.
- Report files changed, tests executed and outstanding issues.
- Never claim tests pass without actually running them.

## Documentation
Keep the README and docs/ directory synchronized
with the implemented system.
