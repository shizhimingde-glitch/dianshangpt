import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
} from "typeorm";

@Entity("待刷单列表")
export class 待刷单列表 {
  @PrimaryGeneratedColumn({ type: "bigint" })
  ID!: number;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  店铺名称!: string;

  @Column({ type: "bigint" })
  商品ID!: number;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  状态!: string;
}
