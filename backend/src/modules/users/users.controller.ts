import type { RequestHandler } from 'express';
import { requireAuth } from '../../middleware/authenticate.js';
import { getValidated } from '../../middleware/validate.js';
import {
  createEmployeeSchemas,
  deactivateEmployeeSchemas,
  getEmployeeSchemas,
  listEmployeesSchemas,
  reactivateEmployeeSchemas,
  resetPasswordSchemas,
  updateEmployeeSchemas,
} from './users.schemas.js';
import {
  createEmployee,
  deactivateEmployee,
  getEmployee,
  listEmployees,
  reactivateEmployee,
  resetEmployeePassword,
  updateEmployee,
} from './users.service.js';

export function createUsersController(options: { bcryptCost: number; apiPrefix: string }) {
  const list: RequestHandler = async (req, res) => {
    const { query } = getValidated(req, listEmployeesSchemas);
    res.json(await listEmployees(query));
  };

  const create: RequestHandler = async (req, res) => {
    const { body } = getValidated(req, createEmployeeSchemas);
    const employee = await createEmployee(body, { bcryptCost: options.bcryptCost });
    res
      .status(201)
      .location(`${options.apiPrefix}/employees/${employee.id}`)
      .json({ data: employee });
  };

  const getOne: RequestHandler = async (req, res) => {
    const { params } = getValidated(req, getEmployeeSchemas);
    res.json({ data: await getEmployee(params.id) });
  };

  const update: RequestHandler = async (req, res) => {
    const { params, body } = getValidated(req, updateEmployeeSchemas);
    const { userId } = requireAuth(req);
    res.json({ data: await updateEmployee(params.id, body, { userId }) });
  };

  const deactivate: RequestHandler = async (req, res) => {
    const { params } = getValidated(req, deactivateEmployeeSchemas);
    const { userId } = requireAuth(req);
    res.json({ data: await deactivateEmployee(params.id, { userId }) });
  };

  const reactivate: RequestHandler = async (req, res) => {
    const { params } = getValidated(req, reactivateEmployeeSchemas);
    res.json({ data: await reactivateEmployee(params.id) });
  };

  const resetPassword: RequestHandler = async (req, res) => {
    const { params, body } = getValidated(req, resetPasswordSchemas);
    const { userId } = requireAuth(req);
    await resetEmployeePassword(
      params.id,
      body.newPassword,
      { userId },
      {
        bcryptCost: options.bcryptCost,
      },
    );
    res.status(204).end();
  };

  return { list, create, getOne, update, deactivate, reactivate, resetPassword };
}
