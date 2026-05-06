import { relations } from "drizzle-orm/relations";
import { users, modelPresets, systemConfig, userPasswords, userSystemPrompts } from "./schema";

export const modelPresetsRelations = relations(modelPresets, ({one}) => ({
	user: one(users, {
		fields: [modelPresets.userId],
		references: [users.id]
	}),
}));

export const usersRelations = relations(users, ({many}) => ({
	modelPresets: many(modelPresets),
	systemConfigs: many(systemConfig),
	userPasswords: many(userPasswords),
	userSystemPrompts: many(userSystemPrompts),
}));

export const systemConfigRelations = relations(systemConfig, ({one}) => ({
	user: one(users, {
		fields: [systemConfig.updatedBy],
		references: [users.id]
	}),
}));

export const userPasswordsRelations = relations(userPasswords, ({one}) => ({
	user: one(users, {
		fields: [userPasswords.userId],
		references: [users.id]
	}),
}));

export const userSystemPromptsRelations = relations(userSystemPrompts, ({one}) => ({
	user: one(users, {
		fields: [userSystemPrompts.userId],
		references: [users.id]
	}),
}));